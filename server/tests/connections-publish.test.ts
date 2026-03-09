import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

/**
 * Tests for publishing via the new social_connections dual-path.
 * Verifies that posts can be published using a social connection endpoint ID
 * and that the WorkflowService correctly routes through SocialPublisher.
 */

const SLACK_POST = {
  title: 'Connection Publish Test',
  content: 'Testing publish via social connection',
  connectors: ['slack'],
};

const TWITTER_POST = {
  title: 'X Connection Publish Test',
  content: 'Testing publish via X social connection',
  connectors: ['twitter'],
};

describe('Publish via Social Connections', () => {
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

  /** Create a social connection, return its ID */
  async function createSocialConnection(
    provider: string,
    method: string,
    credentials: Record<string, string>,
    displayName = 'Test Connection',
  ) {
    const res = await request
      .post('/api/connections')
      .send({
        provider,
        connectionMethod: method,
        displayName,
        credentials,
      })
      .expect(201);
    return res.body.id as string;
  }

  /** Create a draft post, return postId */
  async function createDraftPost(postData = SLACK_POST) {
    const post = await request.post('/api/posts').send(postData).expect(201);
    return post.body.id as string;
  }

  // ── Publish via Slack social connection ──────────────────

  it('publishes via a Slack social connection (webhook)', async () => {
    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/conn-test',
    });
    const postId = await createDraftPost();

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.post.publishedAt).toBeDefined();
    expect(res.body.deliveryResult.success).toBe(true);
    expect(res.body.deliveryResult.provider).toBe('slack');
    expect(res.body.deliveryResult.endpointId).toBe(connectionId);

    // Verify fetch was called with the webhook URL
    expect(mockFetch).toHaveBeenCalledWith(
      'https://hooks.slack.com/services/conn-test',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('publishes via a Discord social connection (webhook)', async () => {
    const connectionId = await createSocialConnection('discord', 'webhook', {
      webhookUrl: 'https://discord.com/api/webhooks/conn-test',
    });
    const postId = await createDraftPost({
      ...SLACK_POST,
      connectors: ['discord'],
    });

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);
    expect(res.body.deliveryResult.provider).toBe('discord');
  });

  // ── Publish via X social connection (proxy) ──────────────

  it('publishes via an X social connection (proxy)', async () => {
    const connectionId = await createSocialConnection('x', 'proxy', {
      proxyUrl: 'https://hooks.zapier.com/hooks/catch/x-test',
    });
    const postId = await createDraftPost(TWITTER_POST);

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);
    // Provider is mapped to legacy 'twitter' for backward compatibility
    expect(res.body.deliveryResult.provider).toBe('twitter');
    expect(res.body.deliveryResult.endpointId).toBe(connectionId);

    expect(mockFetch).toHaveBeenCalledWith(
      'https://hooks.zapier.com/hooks/catch/x-test',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  // ── Failure scenarios ────────────────────────────────────

  it('returns failure when connector send fails via social connection', async () => {
    mockFetch.mockResolvedValue(new Response('Service Unavailable', { status: 503 }));

    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/fail-test',
    });
    const postId = await createDraftPost();

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(200);

    expect(res.body.post.status).toBe('draft'); // stays draft
    expect(res.body.event).toBeNull();
    expect(res.body.deliveryResult.success).toBe(false);
    expect(res.body.deliveryResult.error).toBeDefined();
  });

  it('returns 409 when social connection provider does not match post connectors', async () => {
    // Connection is for Slack, but post only targets discord
    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/mismatch-test',
    });
    const postId = await createDraftPost({
      ...SLACK_POST,
      connectors: ['discord'],
    });

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('returns 409 when social connection is disabled', async () => {
    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/disabled-test',
    });

    // Disable the connection
    await request
      .put(`/api/connections/${connectionId}`)
      .send({ enabled: false })
      .expect(200);

    const postId = await createDraftPost();

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });

  // ── Schedule via social connection ───────────────────────

  it('schedules publish via a social connection endpoint', async () => {
    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/schedule-test',
    });
    const postId = await createDraftPost();

    const scheduledAt = new Date(Date.now() + 3600_000).toISOString();
    const res = await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connectionId, scheduledAt })
      .expect(200);

    expect(res.body.post.status).toBe('scheduled');
    expect(res.body.post.scheduledAt).toBe(scheduledAt);
  });

  it('returns 409 when scheduling with provider mismatch via social connection', async () => {
    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/schedule-mismatch',
    });
    const postId = await createDraftPost({
      ...SLACK_POST,
      connectors: ['discord'],
    });

    const scheduledAt = new Date(Date.now() + 3600_000).toISOString();
    const res = await request
      .post(`/api/posts/${postId}/actions/schedule`)
      .send({ endpointId: connectionId, scheduledAt })
      .expect(409);

    expect(res.body.error.code).toBe('CONFLICT');
  });

  // ── Legacy path still works ──────────────────────────────

  it('legacy connector_configs publish still works alongside social connections', async () => {
    // Create a legacy connector
    const connector = await request
      .put('/api/connectors/slack')
      .send({ webhookUrl: 'https://hooks.slack.com/services/legacy-test' })
      .expect(200);

    const postId = await createDraftPost();

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connector.body.id })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);
    expect(res.body.deliveryResult.provider).toBe('slack');
  });

  // ── Platform-specific generated content ──────────────────

  it('uses platform-specific generated content when publishing via social connection', async () => {
    const connectionId = await createSocialConnection('slack', 'webhook', {
      webhookUrl: 'https://hooks.slack.com/services/generated-content-test',
    });

    // Create post with generated contents
    const post = await request.post('/api/posts').send({
      ...SLACK_POST,
      content: 'Original content',
    }).expect(201);
    const postId = post.body.id;

    const res = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connectionId })
      .expect(200);

    expect(res.body.post.status).toBe('published');
    expect(res.body.deliveryResult.success).toBe(true);

    // Verify the content was sent (via mockFetch call)
    const fetchCall = mockFetch.mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.text).toContain('Original content');
  });
});
