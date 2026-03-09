import { eq, desc, count, type SQL } from 'drizzle-orm';
import { posts, auditLogs } from '../db/schema.js';
import type { AppDb } from '../db/index.js';
import type { Actor } from '../plugins/actor.js';
import type { CreatePostInput, UpdatePostInput, PostResponse, PostListResponse } from 'shared';
import { NotFoundError, ConflictError } from '../lib/errors.js';
import { requireRole, requireOwnerOrRole } from '../lib/authorize.js';

// Statuses that block editing
const IMMUTABLE_STATUSES = ['approved', 'scheduled', 'published'] as const;

export class PostService {
  constructor(private db: AppDb) {}

  create(input: CreatePostInput, actor: Actor): PostResponse {
    requireRole(actor, 'author', 'admin');

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    // Support both legacy (title+content) and new (prompt) modes
    const title = input.title ?? (input.prompt ? input.prompt.slice(0, 100) : '');
    const content = input.content ?? '';

    const post = this.db
      .insert(posts)
      .values({
        id,
        title,
        content,
        prompt: input.prompt ?? null,
        status: 'draft',
        connectors: JSON.stringify(input.connectors),
        sourceType: input.sourceType ?? 'manual',
        sourceRef: input.sourceRef ?? null,
        createdBy: actor.id !== 'system' ? actor.id : null,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    this.audit('post.created', 'post', id, actor, { title });

    return this.toResponse(post);
  }

  findAll(options: {
    status?: string;
    limit?: number;
    offset?: number;
  }): PostListResponse {
    const { status, limit = 50, offset = 0 } = options;

    const condition: SQL | undefined = status ? eq(posts.status, status) : undefined;

    const items = this.db
      .select()
      .from(posts)
      .where(condition)
      .orderBy(desc(posts.createdAt))
      .limit(limit)
      .offset(offset)
      .all();

    const result = this.db
      .select({ total: count() })
      .from(posts)
      .where(condition)
      .get();

    return {
      items: items.map((p) => this.toResponse(p)),
      total: result?.total ?? 0,
      limit,
      offset,
    };
  }

  findById(id: string): PostResponse | null {
    const post = this.db.select().from(posts).where(eq(posts.id, id)).get();
    if (!post) return null;
    return this.toResponse(post);
  }

  update(id: string, input: UpdatePostInput, actor: Actor): PostResponse {
    const post = this.db.select().from(posts).where(eq(posts.id, id)).get();
    if (!post) throw new NotFoundError('Post not found');
    requireOwnerOrRole(actor, post.createdBy, 'admin');

    if (IMMUTABLE_STATUSES.includes(post.status as (typeof IMMUTABLE_STATUSES)[number])) {
      throw new ConflictError(`Cannot update post in '${post.status}' status`);
    }

    const now = new Date().toISOString();
    const updateData: Partial<typeof posts.$inferInsert> = { updatedAt: now };

    if (input.title !== undefined) updateData.title = input.title;
    if (input.content !== undefined) updateData.content = input.content;
    if (input.connectors !== undefined) updateData.connectors = JSON.stringify(input.connectors);

    // review_requested 状態で編集したら draft に戻す
    if (post.status === 'review_requested') {
      updateData.status = 'draft';
    }

    const updated = this.db
      .update(posts)
      .set(updateData)
      .where(eq(posts.id, id))
      .returning()
      .get();

    this.audit('post.updated', 'post', id, actor, input);

    return this.toResponse(updated!);
  }

  remove(id: string, actor: Actor): void {
    const post = this.db.select().from(posts).where(eq(posts.id, id)).get();
    if (!post) throw new NotFoundError('Post not found');
    requireOwnerOrRole(actor, post.createdBy, 'admin');

    if (post.status !== 'draft') {
      throw new ConflictError('Can only delete posts in draft status');
    }

    this.db.delete(posts).where(eq(posts.id, id)).run();
    this.audit('post.deleted', 'post', id, actor, { title: post.title });
  }

  // ── helpers ──────────────────────────────────────────────

  private audit(
    action: string,
    resourceType: string,
    resourceId: string,
    actor: Actor,
    detail: unknown,
  ): void {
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

  private toResponse(row: typeof posts.$inferSelect): PostResponse {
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
}
