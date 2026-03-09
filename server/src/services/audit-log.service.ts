import { eq, and, desc, count, type SQL } from 'drizzle-orm';
import { auditLogs } from '../db/schema.js';
import type { AppDb } from '../db/index.js';

export class AuditLogService {
  constructor(private db: AppDb) {}

  findAll(options: {
    postId?: string;
    resourceType?: string;
    resourceId?: string;
    action?: string;
    limit?: number;
    offset?: number;
  }) {
    const { postId, resourceType, resourceId, action, limit = 50, offset = 0 } = options;

    const conditions: SQL[] = [];

    // postId is a shorthand for resourceType=post + resourceId
    if (postId) {
      conditions.push(eq(auditLogs.resourceType, 'post'));
      conditions.push(eq(auditLogs.resourceId, postId));
    } else {
      if (resourceType) conditions.push(eq(auditLogs.resourceType, resourceType));
      if (resourceId) conditions.push(eq(auditLogs.resourceId, resourceId));
    }
    if (action) conditions.push(eq(auditLogs.action, action));

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const items = this.db
      .select()
      .from(auditLogs)
      .where(where)
      .orderBy(desc(auditLogs.createdAt))
      .limit(Math.min(limit, 200))
      .offset(offset)
      .all();

    const result = this.db.select({ total: count() }).from(auditLogs).where(where).get();

    return {
      items: items.map((row) => ({
        id: row.id,
        actor: row.actor,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId ?? null,
        detail: row.detail ? JSON.parse(row.detail) : null,
        createdAt: row.createdAt,
      })),
      total: result?.total ?? 0,
      limit: Math.min(limit, 200),
      offset,
    };
  }
}
