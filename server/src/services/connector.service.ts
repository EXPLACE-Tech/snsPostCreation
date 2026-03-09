import { eq } from 'drizzle-orm';
import { connectorConfigs, auditLogs } from '../db/schema.js';
import type { AppDb } from '../db/index.js';
import type { Actor } from '../plugins/actor.js';
import type { ConnectorConfigInput } from 'shared';
import { AppError, NotFoundError } from '../lib/errors.js';
import type { ConnectorRegistry } from '../connectors/registry.js';

export class ConnectorService {
  constructor(
    private db: AppDb,
    private registry: ConnectorRegistry,
  ) {}

  findAll() {
    const items = this.db.select().from(connectorConfigs).all();
    return { items: items.map((r) => this.toResponse(r)) };
  }

  findByType(type: string) {
    const config = this.db
      .select()
      .from(connectorConfigs)
      .where(eq(connectorConfigs.type, type))
      .get();
    if (!config) throw new NotFoundError(`Connector '${type}' not found`);
    return this.toResponse(config);
  }

  upsert(type: string, input: ConnectorConfigInput, actor: Actor) {
    const now = new Date().toISOString();
    const existing = this.db
      .select()
      .from(connectorConfigs)
      .where(eq(connectorConfigs.type, type))
      .get();

    if (existing) {
      const updated = this.db
        .update(connectorConfigs)
        .set({
          webhookUrl: input.webhookUrl,
          channelName: input.channelName ?? existing.channelName,
          enabled: input.enabled ?? existing.enabled,
          updatedAt: now,
        })
        .where(eq(connectorConfigs.type, type))
        .returning()
        .get();
      this.audit('connector.updated', 'connector', type, actor, { webhookUrl: input.webhookUrl });
      return this.toResponse(updated!);
    }

    const created = this.db
      .insert(connectorConfigs)
      .values({
        id: crypto.randomUUID(),
        type,
        webhookUrl: input.webhookUrl,
        channelName: input.channelName ?? null,
        enabled: input.enabled ?? true,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    this.audit('connector.updated', 'connector', type, actor, { webhookUrl: input.webhookUrl });
    return this.toResponse(created);
  }

  async test(type: string, actor: Actor) {
    const config = this.db
      .select()
      .from(connectorConfigs)
      .where(eq(connectorConfigs.type, type))
      .get();
    if (!config) throw new NotFoundError(`Connector '${type}' not found`);

    const connector = this.registry.get(type);
    if (!connector) throw new NotFoundError(`Connector type '${type}' not supported`);

    const result = await connector.send(config.webhookUrl, {
      title: 'Test Message',
      content: 'This is a test message from SNS Post Creation.',
    });

    this.audit('connector.tested', 'connector', type, actor, { success: result.success });

    if (!result.success) {
      throw new AppError(400, 'CONNECTOR_TEST_FAILED', result.error ?? 'Test send failed');
    }

    return { success: true, message: 'Test message sent successfully' };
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

  private toResponse(row: typeof connectorConfigs.$inferSelect) {
    return {
      id: row.id,
      type: row.type,
      webhookUrl: row.webhookUrl,
      channelName: row.channelName ?? null,
      enabled: row.enabled,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
