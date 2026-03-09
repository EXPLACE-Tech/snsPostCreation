/**
 * E2E-style workflow test — exercises the full lifecycle through the API
 * using the simplified single-admin workflow (no review process).
 *
 * Scenarios tested:
 *   1. Create draft → Publish from draft
 *   2. Create draft → Generate content → Publish
 *   3. Create draft → Schedule → Cancel → Still draft
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { setupTestApp } from './helpers.js';
import supertest from 'supertest';
import type { FastifyInstance } from 'fastify';
import { vi } from 'vitest';

describe('E2E Workflow: Create Draft → Publish', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const mockFetch = vi.fn();

  beforeAll(async () => {
    app = await setupTestApp({ fetchFn: mockFetch as unknown as typeof globalThis.fetch });
    request = supertest(app.server);
  });
  afterAll(async () => app.close());

  let postId: string;
  let connectorId: string;

  it('Step 1: Register Slack connector', async () => {
    const res = await request
      .put('/api/connectors/slack')
      .send({
        webhookUrl: 'https://hooks.slack.com/services/TEST/WEBHOOK/URL',
        channelName: '#general',
      })
      .expect(200);

    expect(res.body.type).toBe('slack');
    expect(res.body.enabled).toBe(true);
    connectorId = res.body.id;
  });

  it('Step 2: Create a draft post', async () => {
    const res = await request
      .post('/api/posts')
      .send({
        title: 'E2E Test Post',
        content: 'This is an end-to-end test of the simplified workflow.',
        connectors: ['slack'],
      })
      .expect(201);

    expect(res.body.status).toBe('draft');
    expect(res.body.title).toBe('E2E Test Post');
    postId = res.body.id;
  });

  it('Step 3: Verify post appears in list', async () => {
    const res = await request.get('/api/posts').expect(200);
    const found = res.body.items.find((p: { id: string }) => p.id === postId);
    expect(found).toBeDefined();
    expect(found.status).toBe('draft');
  });

  it('Step 4: Publish directly from draft via Slack connector', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response('ok', { status: 200 }),
    );

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectorId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);
    expect(res.body.deliveryResult.provider).toBe('slack');
    expect(res.body.post.publishedAt).toBeTruthy();
  });

  it('Step 5: Verify workflow history', async () => {
    const res = await request.get(`/api/posts/${postId}`).expect(200);

    expect(res.body.status).toBe('published');
    expect(res.body.workflowEvents).toHaveLength(1);

    const [publish] = res.body.workflowEvents;
    expect(publish.eventType).toBe('publish');
    expect(publish.fromStatus).toBe('draft');
    expect(publish.toStatus).toBe('published');
  });

  it('Step 6: Verify audit logs', async () => {
    const res = await request
      .get(`/api/audit-logs?resourceId=${postId}`)
      .expect(200);

    const actions = res.body.items.map((l: { action: string }) => l.action);
    expect(actions).toContain('post.created');
    expect(actions).toContain('post.published');
  });

  it('Step 7: Cannot re-publish (already published)', async () => {
    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectorId })
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });
});

describe('E2E Workflow: Create Draft → Generate → Publish', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const mockFetch = vi.fn();

  beforeAll(async () => {
    app = await setupTestApp({ fetchFn: mockFetch as unknown as typeof globalThis.fetch });
    request = supertest(app.server);
  });
  afterAll(async () => app.close());

  let postId: string;
  let connectorId: string;

  it('Setup: Create connector', async () => {
    const connRes = await request
      .put('/api/connectors/slack')
      .send({ webhookUrl: 'https://hooks.slack.com/services/T/B/X' })
      .expect(200);
    connectorId = connRes.body.id;
  });

  it('Step 1: Create draft post', async () => {
    const res = await request
      .post('/api/posts')
      .send({ title: 'Generate Flow Test', content: 'Original content', connectors: ['slack'] })
      .expect(201);
    postId = res.body.id;
    expect(res.body.status).toBe('draft');
  });

  it('Step 2: Set platform-specific generated content', async () => {
    const res = await request
      .patch(`/api/posts/${postId}/generated-contents`)
      .send({ platform: 'slack', content: 'Generated Slack content for the post' })
      .expect(200);

    expect(res.body.generatedContents.slack).toBe('Generated Slack content for the post');
  });

  it('Step 3: Publish with generated content', async () => {
    mockFetch.mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectorId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);

    // Verify the generated content was used
    const fetchCall = mockFetch.mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.text).toContain('Generated Slack content for the post');
  });

  it('Step 4: Verify workflow history', async () => {
    const res = await request.get(`/api/posts/${postId}`).expect(200);

    expect(res.body.workflowEvents).toHaveLength(1);
    const [publish] = res.body.workflowEvents;
    expect(publish.eventType).toBe('publish');
  });
});

describe('E2E Workflow: Create Draft → Schedule → Cancel → Still Draft', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const mockFetch = vi.fn();

  beforeAll(async () => {
    app = await setupTestApp({ fetchFn: mockFetch as unknown as typeof globalThis.fetch });
    request = supertest(app.server);
  });
  afterAll(async () => app.close());

  let postId: string;
  let connectorId: string;

  it('Setup: Create connector and draft post', async () => {
    const connRes = await request
      .put('/api/connectors/slack')
      .send({ webhookUrl: 'https://hooks.slack.com/services/T/B/sched' })
      .expect(200);
    connectorId = connRes.body.id;

    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Schedule Cancel Test', content: 'Testing schedule cancel', connectors: ['slack'] })
      .expect(201);
    postId = postRes.body.id;
    expect(postRes.body.status).toBe('draft');
  });

  it('Step 1: Schedule from draft', async () => {
    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    const res = await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connectorId, scheduledAt: futureDate })
      .expect(200);

    expect(res.body.post.status).toBe('scheduled');
    expect(res.body.event.eventType).toBe('schedule');
  });

  it('Step 2: Cancel schedule → back to draft', async () => {
    const res = await request
      .post(`/api/posts/${postId}/actions/cancel-schedule`)
      .send({})
      .expect(200);

    expect(res.body.post.status).toBe('draft');
    expect(res.body.post.scheduledAt).toBeNull();
    expect(res.body.event.eventType).toBe('cancel_schedule');
  });

  it('Step 3: Verify post is still draft', async () => {
    const res = await request.get(`/api/posts/${postId}`).expect(200);
    expect(res.body.status).toBe('draft');
  });

  it('Step 4: Verify workflow history', async () => {
    const res = await request.get(`/api/posts/${postId}`).expect(200);

    expect(res.body.workflowEvents).toHaveLength(2);
    const types = res.body.workflowEvents.map((e: { eventType: string }) => e.eventType);
    expect(types).toEqual(['schedule', 'cancel_schedule']);
  });
});
