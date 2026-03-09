import { lte, eq, and } from 'drizzle-orm';
import { posts } from '../db/schema.js';
import type { AppDb } from '../db/index.js';
import type { Actor } from '../plugins/actor.js';
import { WorkflowService } from './workflow.service.js';
import type { ConnectorRegistry } from '../connectors/registry.js';

const SYSTEM_ACTOR: Actor = { type: 'system', id: 'scheduler' };

export class SchedulerService {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private workflowService: WorkflowService;

  constructor(
    private db: AppDb,
    connectorRegistry: ConnectorRegistry,
    private logger?: { info: (msg: string) => void; error: (obj: unknown, msg: string) => void },
  ) {
    this.workflowService = new WorkflowService(db, connectorRegistry);
  }

  start(intervalMs = 60_000): void {
    if (this.intervalId) return;
    this.logger?.info(`[scheduler] Starting with interval ${intervalMs}ms`);
    this.intervalId = setInterval(() => {
      this.tick().catch((err) =>
        this.logger?.error({ err }, '[scheduler] tick error'),
      );
    }, intervalMs);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      this.logger?.info('[scheduler] Stopped');
    }
  }

  async tick(): Promise<number> {
    const now = new Date().toISOString();

    const duePosts = this.db
      .select()
      .from(posts)
      .where(and(eq(posts.status, 'scheduled'), lte(posts.scheduledAt, now)))
      .all();

    if (duePosts.length === 0) return 0;

    this.logger?.info(`[scheduler] Found ${duePosts.length} due post(s)`);

    let published = 0;
    for (const post of duePosts) {
      if (!post.scheduledEndpointId) {
        this.logger?.error({ postId: post.id }, '[scheduler] Post has no scheduledEndpointId');
        continue;
      }

      try {
        const result = await this.workflowService.publish(
          post.id,
          post.scheduledEndpointId,
          SYSTEM_ACTOR,
        );
        if (result.deliveryResult.success) {
          // Clear scheduling fields on success
          this.db
            .update(posts)
            .set({ scheduledAt: null, scheduledEndpointId: null })
            .where(eq(posts.id, post.id))
            .run();
          published++;
          this.logger?.info(`[scheduler] Published post ${post.id}`);
        } else {
          // Failed: stays scheduled, will retry on next tick
          this.logger?.error(
            { postId: post.id, error: result.deliveryResult.error },
            '[scheduler] Publish failed, will retry',
          );
        }
      } catch (err) {
        this.logger?.error({ err, postId: post.id }, '[scheduler] Error publishing post');
      }
    }

    return published;
  }
}
