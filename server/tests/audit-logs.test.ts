import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

const VALID_POST = {
  title: 'Audit Log Test',
  content: 'Testing audit logs',
  connectors: ['slack'],
};

describe('Audit Log API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;

  beforeAll(async () => {
    app = await setupTestApp();
    request = supertest(app.server);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /api/audit-logs', () => {
    it('returns audit log entries', async () => {
      // Create a post to generate audit log entries
      await request.post('/api/posts').send(VALID_POST).expect(201);

      const res = await request.get('/api/audit-logs').expect(200);

      expect(res.body.items).toBeInstanceOf(Array);
      expect(res.body.items.length).toBeGreaterThan(0);
      expect(res.body.total).toBeGreaterThan(0);
      expect(res.body.limit).toBeDefined();
      expect(res.body.offset).toBe(0);

      const entry = res.body.items[0];
      expect(entry.id).toBeDefined();
      expect(entry.actor).toBeDefined();
      expect(entry.action).toBeDefined();
      expect(entry.resourceType).toBeDefined();
      expect(entry.createdAt).toBeDefined();
    });

    it('filters by postId', async () => {
      const post = await request.post('/api/posts').send(VALID_POST).expect(201);
      const postId = post.body.id;

      const res = await request.get(`/api/audit-logs?postId=${postId}`).expect(200);

      expect(res.body.items.length).toBeGreaterThan(0);
      for (const item of res.body.items) {
        expect(item.resourceType).toBe('post');
        expect(item.resourceId).toBe(postId);
      }
    });

    it('filters by action', async () => {
      // Create a post to ensure post.created exists
      await request.post('/api/posts').send(VALID_POST).expect(201);

      const res = await request.get('/api/audit-logs?action=post.created').expect(200);

      expect(res.body.items.length).toBeGreaterThan(0);
      for (const item of res.body.items) {
        expect(item.action).toBe('post.created');
      }
    });

    it('supports pagination', async () => {
      const res = await request.get('/api/audit-logs?limit=1&offset=0').expect(200);

      expect(res.body.items.length).toBeLessThanOrEqual(1);
      expect(res.body.limit).toBe(1);
      expect(res.body.offset).toBe(0);
    });

    it('returns entries in createdAt descending order', async () => {
      // Create multiple entries
      await request.post('/api/posts').send(VALID_POST).expect(201);
      await request.post('/api/posts').send(VALID_POST).expect(201);

      const res = await request.get('/api/audit-logs').expect(200);

      if (res.body.items.length >= 2) {
        const times = res.body.items.map((e: { createdAt: string }) => e.createdAt);
        expect(times).toEqual([...times].sort().reverse());
      }
    });
  });
});
