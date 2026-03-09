import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import { eq } from 'drizzle-orm';
import { setupTestApp } from './helpers.js';
import { posts } from '../src/db/schema.js';
import type { FastifyInstance } from 'fastify';

const VALID_POST = {
  title: 'Test Post',
  content: 'Hello World',
  connectors: ['slack'],
};

describe('Post CRUD API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;

  beforeAll(async () => {
    app = await setupTestApp();
    request = supertest(app.server);
  });

  afterAll(async () => {
    await app.close();
  });

  // ── POST /api/posts ──────────────────────────────────────

  describe('POST /api/posts', () => {
    it('creates a draft post', async () => {
      const res = await request.post('/api/posts').send(VALID_POST).expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.title).toBe('Test Post');
      expect(res.body.content).toBe('Hello World');
      expect(res.body.status).toBe('draft');
      expect(res.body.connectors).toEqual(['slack']);
      expect(res.body.sourceType).toBe('manual');
      expect(res.body.createdAt).toBeDefined();
    });

    it('returns 400 for missing title', async () => {
      const res = await request
        .post('/api/posts')
        .send({ content: 'no title', connectors: ['slack'] })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 for empty connectors', async () => {
      await request
        .post('/api/posts')
        .send({ title: 'T', content: 'C', connectors: [] })
        .expect(400);
    });
  });

  // ── GET /api/posts ───────────────────────────────────────

  describe('GET /api/posts', () => {
    it('returns list of posts', async () => {
      const res = await request.get('/api/posts').expect(200);

      expect(res.body.items).toBeInstanceOf(Array);
      expect(res.body.items.length).toBeGreaterThan(0);
      expect(res.body.total).toBeGreaterThan(0);
      expect(res.body.limit).toBe(50);
      expect(res.body.offset).toBe(0);
    });

    it('filters by status', async () => {
      const res = await request.get('/api/posts?status=draft').expect(200);

      for (const item of res.body.items) {
        expect(item.status).toBe('draft');
      }
    });

    it('supports pagination', async () => {
      const res = await request.get('/api/posts?limit=1&offset=0').expect(200);

      expect(res.body.items.length).toBeLessThanOrEqual(1);
      expect(res.body.limit).toBe(1);
    });
  });

  // ── GET /api/posts/:id ───────────────────────────────────

  describe('GET /api/posts/:id', () => {
    it('returns a single post', async () => {
      const created = await request.post('/api/posts').send(VALID_POST).expect(201);
      const res = await request.get(`/api/posts/${created.body.id}`).expect(200);

      expect(res.body.id).toBe(created.body.id);
      expect(res.body.title).toBe('Test Post');
    });

    it('returns 404 for non-existent id', async () => {
      const res = await request
        .get('/api/posts/00000000-0000-0000-0000-000000000000')
        .expect(404);

      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  // ── PATCH /api/posts/:id ─────────────────────────────────

  describe('PATCH /api/posts/:id', () => {
    it('updates a draft post', async () => {
      const created = await request.post('/api/posts').send(VALID_POST).expect(201);

      const res = await request
        .patch(`/api/posts/${created.body.id}`)
        .send({ title: 'Updated Title' })
        .expect(200);

      expect(res.body.title).toBe('Updated Title');
      expect(res.body.content).toBe('Hello World'); // unchanged
    });

    it('cannot update an approved post (409)', async () => {
      const created = await request.post('/api/posts').send(VALID_POST).expect(201);

      // Directly set status to approved in DB
      app.db.update(posts).set({ status: 'approved' }).where(eq(posts.id, created.body.id)).run();

      const res = await request
        .patch(`/api/posts/${created.body.id}`)
        .send({ title: 'Nope' })
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('returns 404 for non-existent id', async () => {
      await request
        .patch('/api/posts/00000000-0000-0000-0000-000000000000')
        .send({ title: 'X' })
        .expect(404);
    });
  });

  // ── DELETE /api/posts/:id ────────────────────────────────

  describe('DELETE /api/posts/:id', () => {
    it('deletes a draft post', async () => {
      const created = await request.post('/api/posts').send(VALID_POST).expect(201);

      await request.delete(`/api/posts/${created.body.id}`).expect(204);

      // Confirm gone
      await request.get(`/api/posts/${created.body.id}`).expect(404);
    });

    it('cannot delete an approved post (409)', async () => {
      const created = await request.post('/api/posts').send(VALID_POST).expect(201);
      app.db.update(posts).set({ status: 'approved' }).where(eq(posts.id, created.body.id)).run();

      const res = await request.delete(`/api/posts/${created.body.id}`).expect(409);

      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('cannot delete a published post (409)', async () => {
      const created = await request.post('/api/posts').send(VALID_POST).expect(201);
      app.db
        .update(posts)
        .set({ status: 'published' })
        .where(eq(posts.id, created.body.id))
        .run();

      await request.delete(`/api/posts/${created.body.id}`).expect(409);
    });

    it('returns 404 for non-existent id', async () => {
      await request
        .delete('/api/posts/00000000-0000-0000-0000-000000000000')
        .expect(404);
    });
  });
});
