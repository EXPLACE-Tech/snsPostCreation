import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

const VALID_POST = {
  title: 'Publish Test',
  content: 'Testing publish flow',
  connectors: ['slack'],
};

const SLACK_ENDPOINT = {
  webhookUrl: 'https://hooks.slack.com/services/test',
  channelName: '#test',
};

describe('Publish API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const mockFetch = vi.fn();

  beforeAll(async () => {
    app = await setupTestApp({ fetchFn: mockFetch as unknown as typeof fetch });
    request = supertest(app.server);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    mockFetch.mockReset();
    mockFetch.mockResolvedValue(new Response('ok', { status: 200 }));
  });

  /** Create draft post and register endpoint, return { postId, endpointId } */
  async function setupDraftPost() {
    const post = await request.post('/api/posts').send(VALID_POST).expect(201);
    const postId = post.body.id;

    const connector = await request
      .put('/api/connectors/slack')
      .send(SLACK_ENDPOINT)
      .expect(200);

    return { postId, endpointId: connector.body.id };
  }

  // ── Success ────────────────────────────────────────────────

  it('draft → published on successful send', async () => {
    const { postId, endpointId } = await setupDraftPost();

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.post.publishedAt).toBeDefined();
    expect(res.body.event).not.toBeNull();
    expect(res.body.event.eventType).toBe('publish');
    expect(res.body.event.fromStatus).toBe('draft');
    expect(res.body.event.toStatus).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);
    expect(res.body.deliveryResult.provider).toBe('slack');
    expect(res.body.deliveryResult.endpointId).toBe(endpointId);
  });

  it('records workflow_event on publish', async () => {
    const { postId, endpointId } = await setupDraftPost();
    await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId })
      .expect(200);

    const detail = await request.get(`/api/posts/${postId}`).expect(200);
    const publishEvent = detail.body.workflowEvents.find(
      (e: { eventType: string }) => e.eventType === 'publish',
    );
    expect(publishEvent).toBeDefined();
    expect(publishEvent.toStatus).toBe('published');
  });

  it('records audit_log on publish', async () => {
    const { postId, endpointId } = await setupDraftPost();
    await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId })
      .expect(200);

    const logs = await request
      .get(`/api/audit-logs?postId=${postId}&action=post.published`)
      .expect(200);
    expect(logs.body.items.length).toBeGreaterThan(0);
    expect(logs.body.items[0].action).toBe('post.published');
  });

  // ── Status errors ──────────────────────────────────────────

  it('published → publish returns 409', async () => {
    const { postId, endpointId } = await setupDraftPost();

    // Publish from draft
    await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId })
      .expect(200);

    // Try to publish again
    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId })
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });

  // ── Endpoint errors ────────────────────────────────────────

  it('non-existent endpoint returns 404', async () => {
    const post = await request.post('/api/posts').send(VALID_POST).expect(201);

    await request
      .post(`/api/posts/${post.body.id}/actions/publish`)
      .send({ endpointId: '00000000-0000-0000-0000-000000000000' })
      .expect(404);
  });

  it('provider mismatch returns 409', async () => {
    const post = await request
      .post('/api/posts')
      .send({ ...VALID_POST, connectors: ['discord'] }) // post targets discord
      .expect(201);

    // Register a slack endpoint
    const connector = await request
      .put('/api/connectors/slack')
      .send(SLACK_ENDPOINT)
      .expect(200);

    const res = await request
      .post(`/api/posts/${post.body.id}/actions/publish`)
      .send({ endpointId: connector.body.id })
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });

  // ── Send failure ───────────────────────────────────────────

  it('connector failure keeps status as draft', async () => {
    mockFetch.mockResolvedValue(new Response('Not Found', { status: 404 }));

    const { postId, endpointId } = await setupDraftPost();

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId })
      .expect(200);

    expect(res.body.post.status).toBe('draft');
    expect(res.body.event).toBeNull();
    expect(res.body.deliveryResult.success).toBe(false);
    expect(res.body.deliveryResult.error).toBeDefined();
  });

  it('non-existent post returns 404', async () => {
    await request
      .post('/api/posts/00000000-0000-0000-0000-000000000000/actions/publish')
      .send({ endpointId: 'any' })
      .expect(404);
  });
});
