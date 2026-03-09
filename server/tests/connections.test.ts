import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

describe('Social Connections API', () => {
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

  const SLACK_CONNECTION = {
    provider: 'slack',
    connectionMethod: 'webhook',
    displayName: '営業チーム Slack',
    credentials: { webhookUrl: 'https://hooks.slack.com/services/test' },
    metadata: { channelName: '#general' },
  };

  const X_CONNECTION = {
    provider: 'x',
    connectionMethod: 'proxy',
    displayName: '@mycompany',
    credentials: { proxyUrl: 'https://hooks.zapier.com/test' },
  };

  const DISCORD_CONNECTION = {
    provider: 'discord',
    connectionMethod: 'webhook',
    displayName: '開発サーバー Discord',
    credentials: { webhookUrl: 'https://discord.com/api/webhooks/test' },
    metadata: { channelName: '#announcements' },
  };

  // ── POST /api/connections ───────────────────────────────────

  describe('POST /api/connections', () => {
    it('creates a Slack webhook connection', async () => {
      const res = await request
        .post('/api/connections')
        .send(SLACK_CONNECTION)
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.provider).toBe('slack');
      expect(res.body.connectionMethod).toBe('webhook');
      expect(res.body.displayName).toBe('営業チーム Slack');
      expect(res.body.status).toBe('active');
      expect(res.body.enabled).toBe(true);
      expect(res.body.capabilities).toContain('publish');
      expect(res.body.metadata).toEqual({ channelName: '#general' });
      // Credentials should NOT be in response
      expect(res.body.credentialsEncrypted).toBeUndefined();
      expect(res.body.credentials).toBeUndefined();
    });

    it('creates an X proxy connection', async () => {
      const res = await request
        .post('/api/connections')
        .send(X_CONNECTION)
        .expect(201);

      expect(res.body.provider).toBe('x');
      expect(res.body.connectionMethod).toBe('proxy');
      expect(res.body.displayName).toBe('@mycompany');
    });

    it('creates a Discord webhook connection', async () => {
      const res = await request
        .post('/api/connections')
        .send(DISCORD_CONNECTION)
        .expect(201);

      expect(res.body.provider).toBe('discord');
      expect(res.body.connectionMethod).toBe('webhook');
    });

    it('allows multiple connections for the same provider', async () => {
      const conn1 = await request
        .post('/api/connections')
        .send({ ...SLACK_CONNECTION, displayName: 'Slack チーム A' })
        .expect(201);

      const conn2 = await request
        .post('/api/connections')
        .send({ ...SLACK_CONNECTION, displayName: 'Slack チーム B' })
        .expect(201);

      expect(conn1.body.id).not.toBe(conn2.body.id);
      expect(conn1.body.provider).toBe('slack');
      expect(conn2.body.provider).toBe('slack');
    });

    it('rejects webhook connection without HTTPS URL', async () => {
      const res = await request
        .post('/api/connections')
        .send({
          ...SLACK_CONNECTION,
          credentials: { webhookUrl: 'http://insecure.example.com' },
        })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects proxy connection without proxyUrl', async () => {
      const res = await request
        .post('/api/connections')
        .send({
          ...X_CONNECTION,
          credentials: {},
        })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects invalid provider', async () => {
      await request
        .post('/api/connections')
        .send({ ...SLACK_CONNECTION, provider: 'tiktok' })
        .expect(400);
    });
  });

  // ── GET /api/connections ────────────────────────────────────

  describe('GET /api/connections', () => {
    it('returns list of connections', async () => {
      // Ensure at least one exists
      await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);

      const res = await request.get('/api/connections').expect(200);
      expect(res.body.items).toBeInstanceOf(Array);
      expect(res.body.items.length).toBeGreaterThan(0);
      // Verify shape
      const first = res.body.items[0];
      expect(first.provider).toBeDefined();
      expect(first.displayName).toBeDefined();
      expect(first.status).toBeDefined();
      // No credentials in list
      expect(first.credentialsEncrypted).toBeUndefined();
    });
  });

  // ── GET /api/connections/:id ────────────────────────────────

  describe('GET /api/connections/:id', () => {
    it('returns a specific connection', async () => {
      const created = await request.post('/api/connections').send(X_CONNECTION).expect(201);

      const res = await request.get(`/api/connections/${created.body.id}`).expect(200);
      expect(res.body.id).toBe(created.body.id);
      expect(res.body.provider).toBe('x');
      expect(res.body.displayName).toBe('@mycompany');
    });

    it('returns 404 for non-existent connection', async () => {
      await request
        .get('/api/connections/00000000-0000-0000-0000-000000000000')
        .expect(404);
    });
  });

  // ── PUT /api/connections/:id ────────────────────────────────

  describe('PUT /api/connections/:id', () => {
    it('updates displayName', async () => {
      const created = await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);

      const res = await request
        .put(`/api/connections/${created.body.id}`)
        .send({ displayName: '更新されたチーム名' })
        .expect(200);

      expect(res.body.displayName).toBe('更新されたチーム名');
      expect(res.body.provider).toBe('slack');
    });

    it('updates credentials and resets status to active', async () => {
      const created = await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);

      const res = await request
        .put(`/api/connections/${created.body.id}`)
        .send({ credentials: { webhookUrl: 'https://hooks.slack.com/new-url' } })
        .expect(200);

      expect(res.body.status).toBe('active');
    });

    it('toggles enabled state', async () => {
      const created = await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);
      expect(created.body.enabled).toBe(true);

      const res = await request
        .put(`/api/connections/${created.body.id}`)
        .send({ enabled: false })
        .expect(200);

      expect(res.body.enabled).toBe(false);
    });

    it('returns 404 for non-existent connection', async () => {
      await request
        .put('/api/connections/00000000-0000-0000-0000-000000000000')
        .send({ displayName: 'test' })
        .expect(404);
    });
  });

  // ── DELETE /api/connections/:id ──────────────────────────────

  describe('DELETE /api/connections/:id', () => {
    it('deletes a connection', async () => {
      const created = await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);

      await request.delete(`/api/connections/${created.body.id}`).expect(204);

      // Verify it's gone
      await request.get(`/api/connections/${created.body.id}`).expect(404);
    });

    it('returns 404 for non-existent connection', async () => {
      await request
        .delete('/api/connections/00000000-0000-0000-0000-000000000000')
        .expect(404);
    });
  });

  // ── POST /api/connections/:id/test ──────────────────────────

  describe('POST /api/connections/:id/test', () => {
    it('sends a test message successfully', async () => {
      const created = await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);

      const res = await request
        .post(`/api/connections/${created.body.id}/test`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(mockFetch).toHaveBeenCalled();
    });

    it('sends test via X proxy connection', async () => {
      const created = await request.post('/api/connections').send(X_CONNECTION).expect(201);

      const res = await request
        .post(`/api/connections/${created.body.id}/test`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://hooks.zapier.com/test',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    it('returns 400 when test send fails', async () => {
      mockFetch.mockResolvedValue(new Response('error', { status: 500 }));
      const created = await request.post('/api/connections').send(SLACK_CONNECTION).expect(201);

      const res = await request
        .post(`/api/connections/${created.body.id}/test`)
        .expect(400);

      expect(res.body.error.code).toBe('CONNECTION_TEST_FAILED');
    });

    it('returns 404 for non-existent connection', async () => {
      await request
        .post('/api/connections/00000000-0000-0000-0000-000000000000/test')
        .expect(404);
    });
  });
});
