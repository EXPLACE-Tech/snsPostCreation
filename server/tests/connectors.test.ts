import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

const SLACK_ENDPOINT = {
  webhookUrl: 'https://hooks.slack.com/services/test',
  channelName: '#general',
};

const DISCORD_ENDPOINT = {
  webhookUrl: 'https://discord.com/api/webhooks/test',
  channelName: '#announcements',
};

const TWITTER_ENDPOINT = {
  webhookUrl: 'https://api.example.com/twitter-webhook/test',
};

describe('Connector Config API', () => {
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

  // ── PUT /api/connectors/:type ──────────────────────────────

  describe('PUT /api/connectors/:type', () => {
    it('creates a new connector config', async () => {
      const res = await request.put('/api/connectors/slack').send(SLACK_ENDPOINT).expect(200);

      expect(res.body.id).toBeDefined();
      expect(res.body.type).toBe('slack');
      expect(res.body.webhookUrl).toBe(SLACK_ENDPOINT.webhookUrl);
      expect(res.body.channelName).toBe('#general');
      expect(res.body.enabled).toBe(true);
    });

    it('updates an existing connector config', async () => {
      await request.put('/api/connectors/discord').send(DISCORD_ENDPOINT).expect(200);

      const updated = await request
        .put('/api/connectors/discord')
        .send({ webhookUrl: 'https://discord.com/api/webhooks/new', channelName: '#new' })
        .expect(200);

      expect(updated.body.webhookUrl).toBe('https://discord.com/api/webhooks/new');
      expect(updated.body.channelName).toBe('#new');
    });

    it('rejects non-HTTPS URL', async () => {
      const res = await request
        .put('/api/connectors/slack')
        .send({ webhookUrl: 'http://insecure.example.com' })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  // ── GET /api/connectors ────────────────────────────────────

  describe('GET /api/connectors', () => {
    it('returns list of connectors', async () => {
      // Ensure at least one exists
      await request.put('/api/connectors/slack').send(SLACK_ENDPOINT).expect(200);

      const res = await request.get('/api/connectors').expect(200);
      expect(res.body.items).toBeInstanceOf(Array);
      expect(res.body.items.length).toBeGreaterThan(0);
    });
  });

  // ── GET /api/connectors/:type ──────────────────────────────

  describe('GET /api/connectors/:type', () => {
    it('returns a specific connector', async () => {
      await request.put('/api/connectors/slack').send(SLACK_ENDPOINT).expect(200);

      const res = await request.get('/api/connectors/slack').expect(200);
      expect(res.body.type).toBe('slack');
      expect(res.body.webhookUrl).toBe(SLACK_ENDPOINT.webhookUrl);
    });

    it('returns 404 for non-existent type', async () => {
      await request.get('/api/connectors/twitter').expect(404);
    });
  });

  // ── POST /api/connectors/:type/test ────────────────────────

  describe('POST /api/connectors/:type/test', () => {
    it('sends a test message successfully', async () => {
      await request.put('/api/connectors/slack').send(SLACK_ENDPOINT).expect(200);

      const res = await request.post('/api/connectors/slack/test').expect(200);
      expect(res.body.success).toBe(true);
      expect(mockFetch).toHaveBeenCalled();
    });

    it('returns 400 when test send fails', async () => {
      mockFetch.mockResolvedValue(new Response('error', { status: 500 }));
      await request.put('/api/connectors/slack').send(SLACK_ENDPOINT).expect(200);

      const res = await request.post('/api/connectors/slack/test').expect(400);
      expect(res.body.error.code).toBe('CONNECTOR_TEST_FAILED');
    });

    it('returns 404 for non-existent connector', async () => {
      await request.post('/api/connectors/twitter/test').expect(404);
    });
  });
});

// ── Twitter Connector ──────────────────────────────────────

describe('Twitter Connector API', () => {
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

  it('registers a Twitter connector', async () => {
    const res = await request.put('/api/connectors/twitter').send(TWITTER_ENDPOINT).expect(200);

    expect(res.body.id).toBeDefined();
    expect(res.body.type).toBe('twitter');
    expect(res.body.webhookUrl).toBe(TWITTER_ENDPOINT.webhookUrl);
    expect(res.body.enabled).toBe(true);
  });

  it('retrieves the Twitter connector', async () => {
    await request.put('/api/connectors/twitter').send(TWITTER_ENDPOINT).expect(200);

    const res = await request.get('/api/connectors/twitter').expect(200);
    expect(res.body.type).toBe('twitter');
    expect(res.body.webhookUrl).toBe(TWITTER_ENDPOINT.webhookUrl);
  });

  it('sends a test message via Twitter connector', async () => {
    await request.put('/api/connectors/twitter').send(TWITTER_ENDPOINT).expect(200);

    const res = await request.post('/api/connectors/twitter/test').expect(200);
    expect(res.body.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      TWITTER_ENDPOINT.webhookUrl,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('publishes a post via Twitter connector', async () => {
    // Register connector
    const connRes = await request
      .put('/api/connectors/twitter')
      .send(TWITTER_ENDPOINT)
      .expect(200);

    // Create & advance post to approved
    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Twitter Test', content: 'Hello X!', connectors: ['twitter'] })
      .expect(201);
    const postId = postRes.body.id;

    const pubRes = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connRes.body.id })
      .expect(200);

    expect(pubRes.body.post.status).toBe('published');
    expect(pubRes.body.deliveryResult.success).toBe(true);
    expect(pubRes.body.deliveryResult.provider).toBe('twitter');

    // Verify payload sent to webhook
    const fetchCall = mockFetch.mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.text).toContain('Twitter Test');
    expect(body.text).toContain('Hello X!');
  });
});

// ── Instagram Connector ──────────────────────────────────────

const INSTAGRAM_ENDPOINT = {
  webhookUrl: 'https://api.example.com/instagram-webhook/test',
};

describe('Instagram Connector API', () => {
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

  it('registers an Instagram connector', async () => {
    const res = await request.put('/api/connectors/instagram').send(INSTAGRAM_ENDPOINT).expect(200);

    expect(res.body.id).toBeDefined();
    expect(res.body.type).toBe('instagram');
    expect(res.body.webhookUrl).toBe(INSTAGRAM_ENDPOINT.webhookUrl);
    expect(res.body.enabled).toBe(true);
  });

  it('retrieves the Instagram connector', async () => {
    await request.put('/api/connectors/instagram').send(INSTAGRAM_ENDPOINT).expect(200);

    const res = await request.get('/api/connectors/instagram').expect(200);
    expect(res.body.type).toBe('instagram');
    expect(res.body.webhookUrl).toBe(INSTAGRAM_ENDPOINT.webhookUrl);
  });

  it('sends a test message via Instagram connector', async () => {
    await request.put('/api/connectors/instagram').send(INSTAGRAM_ENDPOINT).expect(200);

    const res = await request.post('/api/connectors/instagram/test').expect(200);
    expect(res.body.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      INSTAGRAM_ENDPOINT.webhookUrl,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('publishes a post via Instagram connector', async () => {
    // Register connector
    const connRes = await request
      .put('/api/connectors/instagram')
      .send(INSTAGRAM_ENDPOINT)
      .expect(200);

    // Create & advance post to approved
    const postRes = await request
      .post('/api/posts')
      .send({ title: 'Insta Test', content: 'Hello Instagram!', connectors: ['instagram'] })
      .expect(201);
    const postId = postRes.body.id;

    const pubRes = await request
      .post(`/api/posts/${postId}/actions/publish`)
      .send({ endpointId: connRes.body.id })
      .expect(200);

    expect(pubRes.body.post.status).toBe('published');
    expect(pubRes.body.deliveryResult.success).toBe(true);
    expect(pubRes.body.deliveryResult.provider).toBe('instagram');

    // Verify payload sent to webhook — Instagram uses { caption }
    const fetchCall = mockFetch.mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.caption).toContain('Insta Test');
    expect(body.caption).toContain('Hello Instagram!');
  });
});
