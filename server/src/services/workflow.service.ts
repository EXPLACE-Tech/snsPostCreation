import { eq, asc } from 'drizzle-orm';
import { posts, workflowEvents, auditLogs, connectorConfigs, publishResults, postAttachments, socialConnections } from '../db/schema.js';
import type { AppDb } from '../db/index.js';
import type { Actor } from '../plugins/actor.js';
import type {
  PostResponse,
  WorkflowEventResponse,
  WorkflowActionResponse,
  PostDetailResponse,
  PublishActionResponse,
  BroadcastPublishResponse,
  BroadcastDeliveryResult,
} from 'shared';
import { PROVIDER_TO_LEGACY_TYPE, LEGACY_TYPE_TO_PROVIDER } from 'shared';
import { NotFoundError, ConflictError, ForbiddenError } from '../lib/errors.js';
import { requireRole } from '../lib/authorize.js';
import { decryptCredentials } from '../lib/crypto.js';
import type { ConnectorRegistry } from '../connectors/registry.js';

/** Allowed state transitions: [from] → [to] */
const TRANSITIONS: Record<string, { to: string; auditAction: string }> = {
  'draft:publish': { to: 'published', auditAction: 'post.published' },
  'draft:schedule': { to: 'scheduled', auditAction: 'post.scheduled' },
  'scheduled:cancel_schedule': { to: 'draft', auditAction: 'post.schedule_cancelled' },
  'scheduled:publish': { to: 'published', auditAction: 'post.published' },
};

export class WorkflowService {
  constructor(
    private db: AppDb,
    private connectorRegistry?: ConnectorRegistry,
  ) {}

  requestReview(postId: string, actor: Actor, comment?: string): WorkflowActionResponse {
    requireRole(actor, 'author', 'admin');
    // Authors can only request review on their own posts
    if (actor.role === 'author') {
      const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
      if (!post) throw new NotFoundError('Post not found');
      if (post.createdBy && actor.id !== post.createdBy) {
        throw new ForbiddenError('Authors can only request review on their own posts');
      }
    }
    return this.transition(postId, 'request_review', actor, comment ?? null);
  }

  approve(postId: string, actor: Actor, comment?: string): WorkflowActionResponse {
    requireRole(actor, 'reviewer', 'admin');
    return this.transition(postId, 'approve', actor, comment ?? null);
  }

  reject(postId: string, actor: Actor, reason: string): WorkflowActionResponse {
    requireRole(actor, 'reviewer', 'admin');
    return this.transition(postId, 'reject', actor, reason);
  }

  schedule(postId: string, endpointId: string, scheduledAt: string, actor: Actor): WorkflowActionResponse {
    requireRole(actor, 'reviewer', 'admin');
    const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) throw new NotFoundError('Post not found');

    const key = `${post.status}:schedule`;
    const rule = TRANSITIONS[key];
    if (!rule) {
      throw new ConflictError(`Cannot schedule post in '${post.status}' status`);
    }

    // Verify endpoint — try social_connections first, then connectorConfigs
    let providerType: string;
    const connection = this.db.select().from(socialConnections).where(eq(socialConnections.id, endpointId)).get();
    if (connection) {
      if (!connection.enabled) throw new ConflictError('Endpoint is disabled');
      if (connection.status !== 'active') throw new ConflictError('Connection is not active');
      providerType = PROVIDER_TO_LEGACY_TYPE[connection.provider] ?? connection.provider;
    } else {
      const config = this.db.select().from(connectorConfigs).where(eq(connectorConfigs.id, endpointId)).get();
      if (!config) throw new NotFoundError('Endpoint not found');
      if (!config.enabled) throw new ConflictError('Endpoint is disabled');
      providerType = config.type;
    }

    const postConnectors = JSON.parse(post.connectors) as string[];
    if (!postConnectors.includes(providerType)) {
      throw new ConflictError(`Post does not target '${providerType}' connector`);
    }

    const now = new Date().toISOString();

    const updated = this.db
      .update(posts)
      .set({
        status: rule.to,
        scheduledAt,
        scheduledEndpointId: endpointId,
        updatedAt: now,
      })
      .where(eq(posts.id, postId))
      .returning()
      .get();

    const event = this.db
      .insert(workflowEvents)
      .values({
        id: crypto.randomUUID(),
        postId,
        action: 'schedule',
        fromStatus: post.status,
        toStatus: rule.to,
        actor: actor.id,
        comment: `Scheduled for ${scheduledAt}`,
        createdAt: now,
      })
      .returning()
      .get();

    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action: rule.auditAction,
        resourceType: 'post',
        resourceId: postId,
        detail: JSON.stringify({ scheduledAt, endpointId, provider: providerType }),
      })
      .run();

    return { post: this.toPostResponse(updated!), event: this.toEventResponse(event) };
  }

  cancelSchedule(postId: string, actor: Actor): WorkflowActionResponse {
    requireRole(actor, 'reviewer', 'admin');
    const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) throw new NotFoundError('Post not found');

    const key = `${post.status}:cancel_schedule`;
    const rule = TRANSITIONS[key];
    if (!rule) {
      throw new ConflictError(`Cannot cancel schedule for post in '${post.status}' status`);
    }

    const now = new Date().toISOString();

    const updated = this.db
      .update(posts)
      .set({
        status: rule.to,
        scheduledAt: null,
        scheduledEndpointId: null,
        updatedAt: now,
      })
      .where(eq(posts.id, postId))
      .returning()
      .get();

    const event = this.db
      .insert(workflowEvents)
      .values({
        id: crypto.randomUUID(),
        postId,
        action: 'cancel_schedule',
        fromStatus: post.status,
        toStatus: rule.to,
        actor: actor.id,
        comment: null,
        createdAt: now,
      })
      .returning()
      .get();

    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action: rule.auditAction,
        resourceType: 'post',
        resourceId: postId,
        detail: JSON.stringify({ fromStatus: post.status, toStatus: rule.to }),
      })
      .run();

    return { post: this.toPostResponse(updated!), event: this.toEventResponse(event) };
  }

  async publish(postId: string, endpointId: string, actor: Actor): Promise<PublishActionResponse> {
    const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) throw new NotFoundError('Post not found');

    const key = `${post.status}:publish`;
    const rule = TRANSITIONS[key];
    if (!rule) {
      throw new ConflictError(`Cannot publish post in '${post.status}' status`);
    }

    // Look up endpoint — try social_connections first, then connectorConfigs
    if (!this.connectorRegistry) {
      throw new ConflictError('Connector registry not configured');
    }

    const connection = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.id, endpointId))
      .get();

    if (connection) {
      // ── New path: SocialPublisher via social_connections ──
      return this.publishViaConnection(post, connection, rule, actor);
    }

    // ── Legacy path: Connector via connector_configs ──
    return this.publishViaLegacy(post, endpointId, rule, actor);
  }

  /**
   * Broadcast publish: sends to ALL registered accounts for the given providers.
   * Account freeze countermeasures: staggers posts with delays between same-provider sends.
   */
  async publishAll(
    postId: string,
    requestedProviders: string[] | undefined,
    actor: Actor,
  ): Promise<BroadcastPublishResponse> {
    const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) throw new NotFoundError('Post not found');

    const key = `${post.status}:publish`;
    const rule = TRANSITIONS[key];
    if (!rule) {
      throw new ConflictError(`Cannot publish post in '${post.status}' status`);
    }

    if (!this.connectorRegistry) {
      throw new ConflictError('Connector registry not configured');
    }

    // Determine target providers
    const postConnectors = JSON.parse(post.connectors) as string[];
    const targetProviders = requestedProviders
      ? requestedProviders.filter((p) => {
          const legacyType = PROVIDER_TO_LEGACY_TYPE[p] ?? p;
          return postConnectors.includes(legacyType) || postConnectors.includes(p);
        })
      : postConnectors.map((c) => LEGACY_TYPE_TO_PROVIDER[c] ?? c);

    if (targetProviders.length === 0) {
      throw new ConflictError('No matching providers found for this post');
    }

    // Find all active social_connections for the target providers
    const allConnections = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.enabled, true))
      .all()
      .filter(
        (c) => c.status === 'active' && targetProviders.includes(c.provider),
      );

    if (allConnections.length === 0) {
      throw new ConflictError(
        'No active connections found. Please add connections in 接続管理.',
      );
    }

    const generatedContents = post.generatedContents
      ? JSON.parse(post.generatedContents)
      : null;

    const results: BroadcastDeliveryResult[] = [];

    // Group connections by provider for staggered sending
    const byProvider = new Map<string, typeof allConnections>();
    for (const conn of allConnections) {
      const group = byProvider.get(conn.provider) ?? [];
      group.push(conn);
      byProvider.set(conn.provider, group);
    }

    // Send to each provider's connections with delays between same-provider sends
    for (const [provider, conns] of byProvider) {
      const publisher = this.connectorRegistry.getPublisher(provider);
      if (!publisher) continue;

      const legacyType = PROVIDER_TO_LEGACY_TYPE[provider] ?? provider;
      const platformContent =
        generatedContents?.[legacyType] ??
        generatedContents?.[provider] ??
        post.content;

      for (let i = 0; i < conns.length; i++) {
        // Account freeze countermeasure: delay between same-provider posts
        if (i > 0) {
          const delay = 3000 + Math.random() * 2000; // 3-5 second random delay
          await new Promise((resolve) => setTimeout(resolve, delay));
        }

        const conn = conns[i];
        try {
          const credentials = JSON.parse(
            decryptCredentials(conn.credentialsEncrypted),
          );
          const deliveryResult = await publisher.publish(credentials, {
            title: post.title,
            content: platformContent,
          });

          // Record publish_result
          this.db
            .insert(publishResults)
            .values({
              id: crypto.randomUUID(),
              postId: post.id,
              connectorType: legacyType,
              success: deliveryResult.success,
              responseBody: null,
              errorMessage: deliveryResult.error,
              createdAt: new Date().toISOString(),
            })
            .run();

          results.push({
            connectionId: conn.id,
            connectionName: conn.displayName,
            provider,
            success: deliveryResult.success,
            statusCode: deliveryResult.statusCode,
            error: deliveryResult.error ?? null,
          });
        } catch (err) {
          results.push({
            connectionId: conn.id,
            connectionName: conn.displayName,
            provider,
            success: false,
            statusCode: null,
            error: err instanceof Error ? err.message : 'Unknown error',
          });
        }
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.length - succeeded;

    // If at least one succeeded, mark as published
    if (succeeded > 0) {
      const now = new Date().toISOString();
      const updated = this.db
        .update(posts)
        .set({ status: rule.to, publishedAt: now, updatedAt: now })
        .where(eq(posts.id, post.id))
        .returning()
        .get();

      this.db
        .insert(workflowEvents)
        .values({
          id: crypto.randomUUID(),
          postId: post.id,
          action: 'publish',
          fromStatus: post.status,
          toStatus: rule.to,
          actor: actor.id,
          comment: `Broadcast: ${succeeded}/${results.length} succeeded`,
          createdAt: now,
        })
        .run();

      this.db
        .insert(auditLogs)
        .values({
          id: crypto.randomUUID(),
          actor: actor.id,
          action: rule.auditAction,
          resourceType: 'post',
          resourceId: post.id,
          detail: JSON.stringify({
            broadcast: true,
            total: results.length,
            succeeded,
            failed,
            providers: targetProviders,
          }),
        })
        .run();

      return {
        post: this.toPostResponse(updated!),
        results,
        summary: { total: results.length, succeeded, failed },
      };
    }

    // All failed
    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action: 'post.publish_failed',
        resourceType: 'post',
        resourceId: post.id,
        detail: JSON.stringify({
          broadcast: true,
          total: results.length,
          succeeded: 0,
          failed: results.length,
          errors: results.map((r) => ({ connection: r.connectionName, error: r.error })),
        }),
      })
      .run();

    return {
      post: this.toPostResponse(post),
      results,
      summary: { total: results.length, succeeded: 0, failed: results.length },
    };
  }

  findByIdWithEvents(postId: string): PostDetailResponse | null {
    const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) return null;

    const events = this.db
      .select()
      .from(workflowEvents)
      .where(eq(workflowEvents.postId, postId))
      .orderBy(asc(workflowEvents.createdAt))
      .all();

    const attachments = this.db
      .select()
      .from(postAttachments)
      .where(eq(postAttachments.postId, postId))
      .all();

    return {
      ...this.toPostResponse(post),
      workflowEvents: events.map((e) => this.toEventResponse(e)),
      attachments: attachments.map((a) => ({
        id: a.id,
        filename: a.filename,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        url: `/api/uploads/${postId}/${a.id}/${a.filename}`,
      })),
    };
  }

  // ── private ──────────────────────────────────────────────

  private async publishViaConnection(
    post: typeof posts.$inferSelect,
    connection: typeof socialConnections.$inferSelect,
    rule: { to: string; auditAction: string },
    actor: Actor,
  ): Promise<PublishActionResponse> {
    if (!connection.enabled) {
      throw new ConflictError('Endpoint is disabled');
    }
    if (connection.status !== 'active') {
      throw new ConflictError('Connection is not active');
    }

    // Map provider to legacy type for backward compatibility
    const legacyType = PROVIDER_TO_LEGACY_TYPE[connection.provider] ?? connection.provider;

    const postConnectors = JSON.parse(post.connectors) as string[];
    if (!postConnectors.includes(legacyType)) {
      throw new ConflictError(`Post does not target '${legacyType}' connector`);
    }

    const publisher = this.connectorRegistry!.getPublisher(connection.provider);
    if (!publisher) {
      throw new ConflictError(`No publisher for provider '${connection.provider}'`);
    }

    // Decrypt credentials & send
    const credentials = JSON.parse(decryptCredentials(connection.credentialsEncrypted));
    const generatedContents = post.generatedContents ? JSON.parse(post.generatedContents) : null;
    const platformContent = generatedContents?.[legacyType] ?? generatedContents?.[connection.provider] ?? post.content;

    const deliveryResult = await publisher.publish(credentials, {
      title: post.title,
      content: platformContent,
    });

    // Record publish_result
    this.db
      .insert(publishResults)
      .values({
        id: crypto.randomUUID(),
        postId: post.id,
        connectorType: legacyType,
        success: deliveryResult.success,
        responseBody: null,
        errorMessage: deliveryResult.error,
        createdAt: new Date().toISOString(),
      })
      .run();

    if (deliveryResult.success) {
      const now = new Date().toISOString();
      const updated = this.db
        .update(posts)
        .set({ status: rule.to, publishedAt: now, updatedAt: now })
        .where(eq(posts.id, post.id))
        .returning()
        .get();

      const event = this.db
        .insert(workflowEvents)
        .values({
          id: crypto.randomUUID(),
          postId: post.id,
          action: 'publish',
          fromStatus: post.status,
          toStatus: rule.to,
          actor: actor.id,
          comment: null,
          createdAt: now,
        })
        .returning()
        .get();

      this.db
        .insert(auditLogs)
        .values({
          id: crypto.randomUUID(),
          actor: actor.id,
          action: rule.auditAction,
          resourceType: 'post',
          resourceId: post.id,
          detail: JSON.stringify({
            fromStatus: post.status,
            toStatus: rule.to,
            endpointId: connection.id,
            provider: legacyType,
          }),
        })
        .run();

      return {
        post: this.toPostResponse(updated!),
        event: this.toEventResponse(event),
        deliveryResult: {
          success: true,
          provider: legacyType as PublishActionResponse['deliveryResult']['provider'],
          endpointId: connection.id,
          statusCode: deliveryResult.statusCode,
          error: null,
        },
      };
    }

    // Failure: update connection status if needed
    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action: 'post.publish_failed',
        resourceType: 'post',
        resourceId: post.id,
        detail: JSON.stringify({
          endpointId: connection.id,
          provider: legacyType,
          error: deliveryResult.error,
        }),
      })
      .run();

    return {
      post: this.toPostResponse(post),
      event: null,
      deliveryResult: {
        success: false,
        provider: legacyType as PublishActionResponse['deliveryResult']['provider'],
        endpointId: connection.id,
        statusCode: deliveryResult.statusCode,
        error: deliveryResult.error,
      },
    };
  }

  private async publishViaLegacy(
    post: typeof posts.$inferSelect,
    endpointId: string,
    rule: { to: string; auditAction: string },
    actor: Actor,
  ): Promise<PublishActionResponse> {
    const config = this.db
      .select()
      .from(connectorConfigs)
      .where(eq(connectorConfigs.id, endpointId))
      .get();
    if (!config) throw new NotFoundError('Endpoint not found');
    if (!config.enabled) {
      throw new ConflictError('Endpoint is disabled');
    }

    const postConnectors = JSON.parse(post.connectors) as string[];
    if (!postConnectors.includes(config.type)) {
      throw new ConflictError(`Post does not target '${config.type}' connector`);
    }

    const connector = this.connectorRegistry!.get(config.type);
    if (!connector) {
      throw new ConflictError(`No connector for type '${config.type}'`);
    }

    const generatedContents = post.generatedContents ? JSON.parse(post.generatedContents) : null;
    const platformContent = generatedContents?.[config.type] ?? post.content;

    const deliveryResult = await connector.send(config.webhookUrl, {
      title: post.title,
      content: platformContent,
    });

    // Record publish_result
    this.db
      .insert(publishResults)
      .values({
        id: crypto.randomUUID(),
        postId: post.id,
        connectorType: config.type,
        success: deliveryResult.success,
        responseBody: null,
        errorMessage: deliveryResult.error,
        createdAt: new Date().toISOString(),
      })
      .run();

    if (deliveryResult.success) {
      const now = new Date().toISOString();
      const updated = this.db
        .update(posts)
        .set({ status: rule.to, publishedAt: now, updatedAt: now })
        .where(eq(posts.id, post.id))
        .returning()
        .get();

      const event = this.db
        .insert(workflowEvents)
        .values({
          id: crypto.randomUUID(),
          postId: post.id,
          action: 'publish',
          fromStatus: post.status,
          toStatus: rule.to,
          actor: actor.id,
          comment: null,
          createdAt: now,
        })
        .returning()
        .get();

      this.db
        .insert(auditLogs)
        .values({
          id: crypto.randomUUID(),
          actor: actor.id,
          action: rule.auditAction,
          resourceType: 'post',
          resourceId: post.id,
          detail: JSON.stringify({
            fromStatus: post.status,
            toStatus: rule.to,
            endpointId,
            provider: config.type,
          }),
        })
        .run();

      return {
        post: this.toPostResponse(updated!),
        event: this.toEventResponse(event),
        deliveryResult: {
          success: true,
          provider: config.type as PublishActionResponse['deliveryResult']['provider'],
          endpointId: config.id,
          statusCode: deliveryResult.statusCode,
          error: null,
        },
      };
    }

    // Failure
    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action: 'post.publish_failed',
        resourceType: 'post',
        resourceId: post.id,
        detail: JSON.stringify({
          endpointId,
          provider: config.type,
          error: deliveryResult.error,
        }),
      })
      .run();

    return {
      post: this.toPostResponse(post),
      event: null,
      deliveryResult: {
        success: false,
        provider: config.type as PublishActionResponse['deliveryResult']['provider'],
        endpointId: config.id,
        statusCode: deliveryResult.statusCode,
        error: deliveryResult.error,
      },
    };
  }

  private transition(
    postId: string,
    action: string,
    actor: Actor,
    comment: string | null,
  ): WorkflowActionResponse {
    const post = this.db.select().from(posts).where(eq(posts.id, postId)).get();
    if (!post) throw new NotFoundError('Post not found');

    const key = `${post.status}:${action}`;
    const rule = TRANSITIONS[key];
    if (!rule) {
      throw new ConflictError(
        `Cannot '${action}' post in '${post.status}' status`,
      );
    }

    const now = new Date().toISOString();
    const eventId = crypto.randomUUID();

    // Update post status
    const updated = this.db
      .update(posts)
      .set({ status: rule.to, updatedAt: now })
      .where(eq(posts.id, postId))
      .returning()
      .get();

    // Record workflow event
    const event = this.db
      .insert(workflowEvents)
      .values({
        id: eventId,
        postId,
        action,
        fromStatus: post.status,
        toStatus: rule.to,
        actor: actor.id,
        comment,
        createdAt: now,
      })
      .returning()
      .get();

    // Audit log
    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action: rule.auditAction,
        resourceType: 'post',
        resourceId: postId,
        detail: JSON.stringify({ fromStatus: post.status, toStatus: rule.to, comment }),
      })
      .run();

    return {
      post: this.toPostResponse(updated!),
      event: this.toEventResponse(event),
    };
  }

  private toPostResponse(row: typeof posts.$inferSelect): PostResponse {
    return {
      id: row.id,
      title: row.title,
      content: row.content,
      prompt: row.prompt ?? null,
      generatedContents: row.generatedContents ? JSON.parse(row.generatedContents) : null,
      status: row.status as PostResponse['status'],
      connectors: JSON.parse(row.connectors) as string[],
      sourceType: row.sourceType,
      sourceRef: row.sourceRef ?? null,
      publishedAt: row.publishedAt ?? null,
      scheduledAt: row.scheduledAt ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toEventResponse(row: typeof workflowEvents.$inferSelect): WorkflowEventResponse {
    return {
      id: row.id,
      eventType: row.action as WorkflowEventResponse['eventType'],
      fromStatus: row.fromStatus as WorkflowEventResponse['fromStatus'],
      toStatus: row.toStatus as WorkflowEventResponse['toStatus'],
      reason: row.comment ?? null,
      actor: row.actor,
      createdAt: row.createdAt,
    };
  }
}
