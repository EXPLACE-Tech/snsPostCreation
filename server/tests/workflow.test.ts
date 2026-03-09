import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

const VALID_POST = {
  title: 'Workflow Test',
  content: 'Testing workflow transitions',
  connectors: ['slack'],
};

const SLACK_ENDPOINT = {
  webhookUrl: 'https://hooks.slack.com/services/workflow-test',
};

describe('Workflow API', () => {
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

  /** Helper: create a draft post and return its id */
  async function createDraft(): Promise<string> {
    const res = await request.post('/api/posts').send(VALID_POST).expect(201);
    return res.body.id;
  }

  /** Helper: register a Slack connector and return its id */
  async function createEndpoint(): Promise<string> {
    const res = await request
      .put('/api/connectors/slack')
      .send(SLACK_ENDPOINT)
      .expect(200);
    return res.body.id;
  }

  /** Helper: schedule a draft post and return its id (in scheduled state) */
  async function createScheduled(endpointId: string): Promise<string> {
    const id = await createDraft();
    const futureDate = new Date(Date.now() + 3600_000).toISOString();
    await request
      .post(`/api/posts/${id}/actions/schedule`)
      .send({ endpointId, scheduledAt: futureDate })
      .expect(200);
    return id;
  }

  // ── Success transitions ────────────────────────────────────

  describe('POST /api/posts/:id/actions/publish', () => {
    it('draft → published', async () => {
      const id = await createDraft();
      const endpointId = await createEndpoint();

      const res = await request
        .post(`/api/posts/${id}/actions/publish`)
        .send({ endpointId })
        .expect(200);

      expect(res.body.post.status).toBe('published');
      expect(res.body.event.eventType).toBe('publish');
      expect(res.body.event.fromStatus).toBe('draft');
      expect(res.body.event.toStatus).toBe('published');
    });

    it('scheduled → published', async () => {
      const endpointId = await createEndpoint();
      const id = await createScheduled(endpointId);

      const res = await request
        .post(`/api/posts/${id}/actions/publish`)
        .send({ endpointId })
        .expect(200);

      expect(res.body.post.status).toBe('published');
      expect(res.body.event.eventType).toBe('publish');
      expect(res.body.event.fromStatus).toBe('scheduled');
      expect(res.body.event.toStatus).toBe('published');
    });
  });

  describe('POST /api/posts/:id/actions/schedule', () => {
    it('draft → scheduled', async () => {
      const id = await createDraft();
      const endpointId = await createEndpoint();

      const futureDate = new Date(Date.now() + 3600_000).toISOString();
      const res = await request
        .post(`/api/posts/${id}/actions/schedule`)
        .send({ endpointId, scheduledAt: futureDate })
        .expect(200);

      expect(res.body.post.status).toBe('scheduled');
      expect(res.body.event.eventType).toBe('schedule');
      expect(res.body.event.fromStatus).toBe('draft');
      expect(res.body.event.toStatus).toBe('scheduled');
    });
  });

  describe('POST /api/posts/:id/actions/cancel-schedule', () => {
    it('scheduled → draft (cancel_schedule)', async () => {
      const endpointId = await createEndpoint();
      const id = await createScheduled(endpointId);

      const res = await request
        .post(`/api/posts/${id}/actions/cancel-schedule`)
        .send({})
        .expect(200);

      expect(res.body.post.status).toBe('draft');
      expect(res.body.post.scheduledAt).toBeNull();
      expect(res.body.event.eventType).toBe('cancel_schedule');
      expect(res.body.event.fromStatus).toBe('scheduled');
      expect(res.body.event.toStatus).toBe('draft');
    });
  });

  // ── GET /api/posts/:id with workflowEvents ─────────────────

  describe('GET /api/posts/:id (workflowEvents)', () => {
    it('includes workflowEvents in ascending order', async () => {
      const endpointId = await createEndpoint();
      const id = await createDraft();

      // draft → scheduled → draft (cancel) → scheduled again
      const futureDate1 = new Date(Date.now() + 3600_000).toISOString();
      await request
        .post(`/api/posts/${id}/actions/schedule`)
        .send({ endpointId, scheduledAt: futureDate1 })
        .expect(200);
      await request
        .post(`/api/posts/${id}/actions/cancel-schedule`)
        .send({})
        .expect(200);
      const futureDate2 = new Date(Date.now() + 7200_000).toISOString();
      await request
        .post(`/api/posts/${id}/actions/schedule`)
        .send({ endpointId, scheduledAt: futureDate2 })
        .expect(200);

      const res = await request.get(`/api/posts/${id}`).expect(200);

      expect(res.body.workflowEvents).toHaveLength(3);
      expect(res.body.workflowEvents[0].eventType).toBe('schedule');
      expect(res.body.workflowEvents[1].eventType).toBe('cancel_schedule');
      expect(res.body.workflowEvents[2].eventType).toBe('schedule');

      // Verify ascending order
      const times = res.body.workflowEvents.map((e: { createdAt: string }) => e.createdAt);
      expect(times).toEqual([...times].sort());
    });

    it('returns empty workflowEvents for a fresh draft', async () => {
      const id = await createDraft();
      const res = await request.get(`/api/posts/${id}`).expect(200);

      expect(res.body.workflowEvents).toEqual([]);
    });
  });

  // ── Error cases ────────────────────────────────────────────

  describe('Error cases', () => {
    it('published → publish returns 409', async () => {
      const id = await createDraft();
      const endpointId = await createEndpoint();

      // Publish first
      await request
        .post(`/api/posts/${id}/actions/publish`)
        .send({ endpointId })
        .expect(200);

      // Try again
      const res = await request
        .post(`/api/posts/${id}/actions/publish`)
        .send({ endpointId })
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('published → schedule returns 409', async () => {
      const id = await createDraft();
      const endpointId = await createEndpoint();

      await request
        .post(`/api/posts/${id}/actions/publish`)
        .send({ endpointId })
        .expect(200);

      const futureDate = new Date(Date.now() + 3600_000).toISOString();
      const res = await request
        .post(`/api/posts/${id}/actions/schedule`)
        .send({ endpointId, scheduledAt: futureDate })
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('draft → cancel-schedule returns 409', async () => {
      const id = await createDraft();

      const res = await request
        .post(`/api/posts/${id}/actions/cancel-schedule`)
        .send({})
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('scheduled → schedule returns 409', async () => {
      const endpointId = await createEndpoint();
      const id = await createScheduled(endpointId);

      const futureDate = new Date(Date.now() + 3600_000).toISOString();
      const res = await request
        .post(`/api/posts/${id}/actions/schedule`)
        .send({ endpointId, scheduledAt: futureDate })
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('non-existent post returns 404', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const endpointId = await createEndpoint();

      await request
        .post(`/api/posts/${fakeId}/actions/publish`)
        .send({ endpointId })
        .expect(404);

      const futureDate = new Date(Date.now() + 3600_000).toISOString();
      await request
        .post(`/api/posts/${fakeId}/actions/schedule`)
        .send({ endpointId, scheduledAt: futureDate })
        .expect(404);

      await request
        .post(`/api/posts/${fakeId}/actions/cancel-schedule`)
        .send({})
        .expect(404);
    });
  });
});
