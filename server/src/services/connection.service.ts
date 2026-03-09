import { eq } from 'drizzle-orm';
import { socialConnections, auditLogs } from '../db/schema.js';
import type { AppDb } from '../db/index.js';
import type { Actor } from '../plugins/actor.js';
import type { CreateConnectionInput, UpdateConnectionInput, SocialConnectionResponse } from 'shared';
import { NotFoundError, AppError } from '../lib/errors.js';
import { encryptCredentials, decryptCredentials, getEncryptionKey } from '../lib/crypto.js';
import type { ConnectorRegistry } from '../connectors/registry.js';
import { PROVIDER_TO_LEGACY_TYPE } from 'shared';

export class ConnectionService {
  constructor(
    private db: AppDb,
    private registry: ConnectorRegistry,
  ) {}

  findAll(): { items: SocialConnectionResponse[] } {
    const items = this.db.select().from(socialConnections).all();
    return { items: items.map((r) => this.toResponse(r)) };
  }

  findById(id: string): SocialConnectionResponse {
    const conn = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.id, id))
      .get();
    if (!conn) throw new NotFoundError('Connection not found');
    return this.toResponse(conn);
  }

  findByProvider(provider: string): { items: SocialConnectionResponse[] } {
    const items = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.provider, provider))
      .all();
    return { items: items.map((r) => this.toResponse(r)) };
  }

  create(input: CreateConnectionInput, actor: Actor): SocialConnectionResponse {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    // Validate that credentials contain required fields for the connection method
    this.validateCredentials(input.connectionMethod, input.credentials);

    const encKey = getEncryptionKey();
    const credentialsEncrypted = encryptCredentials(
      JSON.stringify(input.credentials),
      encKey,
    );

    const row = this.db
      .insert(socialConnections)
      .values({
        id,
        provider: input.provider,
        connectionMethod: input.connectionMethod,
        displayName: input.displayName,
        credentialsEncrypted,
        status: 'active',
        capabilities: JSON.stringify(['publish']),
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    this.audit('connection.created', 'connection', id, actor, {
      provider: input.provider,
      connectionMethod: input.connectionMethod,
    });

    return this.toResponse(row);
  }

  update(id: string, input: UpdateConnectionInput, actor: Actor): SocialConnectionResponse {
    const existing = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.id, id))
      .get();
    if (!existing) throw new NotFoundError('Connection not found');

    const now = new Date().toISOString();
    const updateData: Record<string, unknown> = { updatedAt: now };

    if (input.displayName !== undefined) {
      updateData.displayName = input.displayName;
    }
    if (input.credentials !== undefined) {
      const encKey = getEncryptionKey();
      updateData.credentialsEncrypted = encryptCredentials(
        JSON.stringify(input.credentials),
        encKey,
      );
      // Reset status to active when credentials are updated
      updateData.status = 'active';
    }
    if (input.metadata !== undefined) {
      updateData.metadata = JSON.stringify(input.metadata);
    }
    if (input.enabled !== undefined) {
      updateData.enabled = input.enabled;
    }

    const updated = this.db
      .update(socialConnections)
      .set(updateData)
      .where(eq(socialConnections.id, id))
      .returning()
      .get();

    this.audit('connection.updated', 'connection', id, actor, {
      provider: existing.provider,
    });

    return this.toResponse(updated!);
  }

  delete(id: string, actor: Actor): void {
    const existing = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.id, id))
      .get();
    if (!existing) throw new NotFoundError('Connection not found');

    this.db.delete(socialConnections).where(eq(socialConnections.id, id)).run();

    this.audit('connection.deleted', 'connection', id, actor, {
      provider: existing.provider,
    });
  }

  async test(id: string, actor: Actor): Promise<{ success: boolean; message: string }> {
    const conn = this.db
      .select()
      .from(socialConnections)
      .where(eq(socialConnections.id, id))
      .get();
    if (!conn) throw new NotFoundError('Connection not found');

    // Get the publisher for this provider
    const publisher = this.registry.getPublisher(conn.provider);
    if (!publisher) {
      throw new AppError(400, 'UNSUPPORTED_PROVIDER', `Provider '${conn.provider}' is not supported`);
    }

    // Decrypt credentials
    const encKey = getEncryptionKey();
    const credentials = JSON.parse(decryptCredentials(conn.credentialsEncrypted, encKey));

    const result = await publisher.publish(credentials, {
      title: 'Test Message',
      content: 'This is a test message from SNS Post Creation.',
    });

    this.audit('connection.tested', 'connection', id, actor, {
      provider: conn.provider,
      success: result.success,
    });

    if (!result.success) {
      // Update status to invalid
      this.db
        .update(socialConnections)
        .set({ status: 'invalid', updatedAt: new Date().toISOString() })
        .where(eq(socialConnections.id, id))
        .run();

      throw new AppError(400, 'CONNECTION_TEST_FAILED', result.error ?? 'Test send failed');
    }

    return { success: true, message: 'テスト送信が成功しました' };
  }

  // ── private ──────────────────────────────────────────────

  private validateCredentials(method: string, credentials: Record<string, string>): void {
    switch (method) {
      case 'webhook':
        if (!credentials.webhookUrl) {
          throw new AppError(400, 'VALIDATION_ERROR', 'webhook 方式では webhookUrl が必要です');
        }
        if (!credentials.webhookUrl.startsWith('https://')) {
          throw new AppError(400, 'VALIDATION_ERROR', 'webhookUrl は HTTPS である必要があります');
        }
        break;
      case 'proxy':
        if (!credentials.proxyUrl) {
          throw new AppError(400, 'VALIDATION_ERROR', 'proxy 方式では proxyUrl が必要です');
        }
        if (!credentials.proxyUrl.startsWith('https://')) {
          throw new AppError(400, 'VALIDATION_ERROR', 'proxyUrl は HTTPS である必要があります');
        }
        break;
      case 'oauth':
        if (!credentials.accessToken) {
          throw new AppError(400, 'VALIDATION_ERROR', 'oauth 方式では accessToken が必要です');
        }
        break;
      case 'api_token':
        if (!credentials.apiKey && !credentials.accessToken) {
          throw new AppError(400, 'VALIDATION_ERROR', 'api_token 方式では apiKey または accessToken が必要です');
        }
        break;
    }
  }

  private audit(
    action: string,
    resourceType: string,
    resourceId: string,
    actor: Actor,
    detail: unknown,
  ) {
    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actor: actor.id,
        action,
        resourceType,
        resourceId,
        detail: JSON.stringify(detail),
      })
      .run();
  }

  private toResponse(row: typeof socialConnections.$inferSelect): SocialConnectionResponse {
    return {
      id: row.id,
      provider: row.provider as SocialConnectionResponse['provider'],
      connectionMethod: row.connectionMethod as SocialConnectionResponse['connectionMethod'],
      displayName: row.displayName,
      status: row.status as SocialConnectionResponse['status'],
      capabilities: JSON.parse(row.capabilities) as string[],
      metadata: row.metadata ? (JSON.parse(row.metadata) as Record<string, string>) : null,
      enabled: row.enabled,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
