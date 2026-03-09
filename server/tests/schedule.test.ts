import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { eq } from 'drizzle-orm';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';
import { SchedulerService } from '../src/services/scheduler.service.js';
import { ConnectorRegistry } from '../src/connectors/registry.js';
import { posts } from '../src/db/schema.js';

describe('Schedule Publish API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const mockFetch = vi.fn();

  beforeAll(async () => {
    app = await setupTestApp({ fetchFn: mockFetch as unknown as typeof fetch });
    request = supertest(app.server);
  });
  afterAll(async () => app.close());

  beforeEach(() => {
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(new Response('ok', { status: 200 }));
  });

  let postId: string;
  let connectorId: string;

  it('Setup: Create connector and draft post', async () => {
    const connRes = await request
      .put('/api/connectors/slack')
      .send({ webhookUrl: 'https://hooks.slack.com/services/T/B/X' })
      .expect(200);
    connectorId = connRes.body.id;

    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Schedule Test', content: 'Testing schedule', connectors: ['slack'] })
      .expect(201);
    postId = postRes.body.id;
  });

  it('schedules a draft post for a future date', async () => {
    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    const res = await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connectorId, scheduledAt: futureDate })
      .expect(200);

    expect(res.body.post.status).toBe('scheduled');
    expect(res.body.post.scheduledAt).toBeTruthy();
    expect(res.body.event.eventType).toBe('schedule');
  });

  it('rejects past date schedule', async () => {
    // First cancel the existing schedule (returns to draft)
    await request.post(`/api/posts/${postId}/actions/cancel-schedule`).send({}).expect(200);

    const pastDate = new Date(Date.now() - 3600_000).toISOString();
    await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connectorId, scheduledAt: pastDate })
      .expect(400);
  });

  it('rejects schedule with invalid endpoint', async () => {
    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: 'nonexistent', scheduledAt: futureDate })
      .expect(404);
  });

  it('rejects schedule from published status', async () => {
    // Create a post and publish it
    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Published Post', content: 'Cannot schedule', connectors: ['slack'] })
      .expect(201);

    mockFetch.mockResolvedValueOnce(new Response('ok', { status: 200 }));
    await request
      .post(`/api/posts/${postRes.body.id}/actions/publish`)
      .send({ endpointId: connectorId })
      .expect(200);

    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    await request
      .post(`/api/posts/${postRes.body.id}/actions/schedule`)
      .send({ endpointId: connectorId, scheduledAt: futureDate })
      .expect(409);
  });

  it('cancels a scheduled post back to draft', async () => {
    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connectorId, scheduledAt: futureDate })
      .expect(200);

    const res = await request
      .post(`/api/posts/${postId}/actions/cancel-schedule`)
      .send({})
      .expect(200);

    expect(res.body.post.status).toBe('draft');
    expect(res.body.post.scheduledAt).toBeNull();
    expect(res.body.event.eventType).toBe('cancel_schedule');
  });

  it('rejects cancel-schedule on non-scheduled post', async () => {
    await request
      .post(`/api/posts/${postId}/actions/cancel-schedule`)
      .send({})
      .expect(409);
  });
});

describe('Scheduler Service', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const mockFetch = vi.fn();

  beforeAll(async () => {
    app = await setupTestApp({ fetchFn: mockFetch as unknown as typeof fetch });
    request = supertest(app.server);
  });
  afterAll(async () => app.close());

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('publishes due posts', async () => {
    const connRes = await request
      .put('/api/connectors/slack')
      .send({ webhookUrl: 'https://hooks.slack.com/services/T/B/sched' })
      .expect(200);

    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Auto Publish', content: 'Scheduler will publish', connectors: ['slack'] })
      .expect(201);
    const postId = postRes.body.id;

    // Schedule for future to pass validation
    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connRes.body.id, scheduledAt: futureDate })
      .expect(200);

    // Manually set scheduledAt to the past for testing
    app.db
      .update(posts)
      .set({ scheduledAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(posts.id, postId))
      .run();

    // Mock successful webhook
    mockFetch.mockResolvedValueOnce(new Response('ok', { status: 200 }));

    // Run scheduler tick
    const registry = new ConnectorRegistry(mockFetch as unknown as typeof fetch);
    const scheduler = new SchedulerService(app.db, registry);
    const published = await scheduler.tick();

    expect(published).toBe(1);
    expect(mockFetch).toHaveBeenCalled();

    // Verify post is now published
    const detail = await request.get(`/api/posts/${postId}`).expect(200);
    expect(detail.body.status).toBe('published');
  });

  it('skips future scheduled posts', async () => {
    const connRes = await request
      .put('/api/connectors/discord')
      .send({ webhookUrl: 'https://discord.com/api/webhooks/sched/test' })
      .expect(200);

    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Future Post', content: 'Not yet', connectors: ['discord'] })
      .expect(201);
    const postId = postRes.body.id;

    const futureDate = new Date(Date.now() + 86400_000).toISOString();
    await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connRes.body.id, scheduledAt: futureDate })
      .expect(200);

    const registry = new ConnectorRegistry(mockFetch as unknown as typeof fetch);
    const scheduler = new SchedulerService(app.db, registry);
    const published = await scheduler.tick();

    expect(published).toBe(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('keeps post scheduled on publish failure', async () => {
    const connRes = await request
      .put('/api/connectors/slack')
      .send({ webhookUrl: 'https://hooks.slack.com/services/T/B/fail' })
      .expect(200);

    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Fail Post', content: 'Will fail', connectors: ['slack'] })
      .expect(201);
    const postId = postRes.body.id;

    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connRes.body.id, scheduledAt: futureDate })
      .expect(200);

    // Set past time for scheduler
    app.db
      .update(posts)
      .set({ scheduledAt: new Date(Date.now() - 60_000).toISOString() })
      .where(eq(posts.id, postId))
      .run();

    // Mock failed webhook
    mockFetch.mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }));

    const registry = new ConnectorRegistry(mockFetch as unknown as typeof fetch);
    const scheduler = new SchedulerService(app.db, registry);
    const published = await scheduler.tick();

    expect(published).toBe(0);

    // Verify post stays scheduled on failure
    const detail = await request.get(`/api/posts/${postId}`).expect(200);
    expect(detail.body.status).toBe('scheduled');
  });
});
