import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import supertest from 'supertest';
import path from 'node:path';
import fs from 'node:fs';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

describe('File Upload API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;

  beforeAll(async () => {
    app = await setupTestApp();
    request = supertest(app.server);
  });

  afterAll(async () => {
    // Clean up .data/uploads created during tests
    const uploadDir = path.join(process.cwd(), '.data', 'uploads');
    if (fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
    await app.close();
  });

  /** Create a draft post and return its id */
  async function createPost(): Promise<string> {
    const res = await request
      .post('/api/posts')
      .send({ title: 'Upload Test', content: 'Body', connectors: ['slack'] })
      .expect(201);
    return res.body.id;
  }

  // ── Upload ─────────────────────────────────────────────────

  it('uploads an image attachment and returns 201', async () => {
    const postId = await createPost();

    const res = await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('fake-png-data'), {
        filename: 'photo.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(res.body.id).toBeDefined();
    expect(res.body.filename).toBe('photo.png');
    expect(res.body.mimeType).toBe('image/png');
    expect(res.body.sizeBytes).toBeGreaterThan(0);
    expect(res.body.url).toContain(`/api/uploads/${postId}/`);
  });

  it('uploads a PDF attachment', async () => {
    const postId = await createPost();

    const res = await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('%PDF-1.4 fake'), {
        filename: 'document.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    expect(res.body.mimeType).toBe('application/pdf');
    expect(res.body.filename).toBe('document.pdf');
  });

  it('rejects unsupported MIME types', async () => {
    const postId = await createPost();

    const res = await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'malware.exe',
        contentType: 'application/x-msdownload',
      })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for non-existent post', async () => {
    await request
      .post('/api/posts/00000000-0000-0000-0000-000000000000/attachments')
      .attach('file', Buffer.from('data'), {
        filename: 'test.png',
        contentType: 'image/png',
      })
      .expect(404);
  });

  // ── List ───────────────────────────────────────────────────

  it('lists attachments for a post', async () => {
    const postId = await createPost();

    // Upload two files
    await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('img1'), { filename: 'a.png', contentType: 'image/png' })
      .expect(201);

    await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('img2'), { filename: 'b.jpg', contentType: 'image/jpeg' })
      .expect(201);

    const res = await request.get(`/api/posts/${postId}/attachments`).expect(200);

    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].filename).toBeDefined();
    expect(res.body.items[1].filename).toBeDefined();
  });

  // ── Delete ─────────────────────────────────────────────────

  it('deletes an attachment', async () => {
    const postId = await createPost();

    const uploadRes = await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('to-delete'), { filename: 'delete-me.png', contentType: 'image/png' })
      .expect(201);

    const attachmentId = uploadRes.body.id;

    // Delete
    await request.delete(`/api/posts/${postId}/attachments/${attachmentId}`).expect(204);

    // Verify it's gone
    const listRes = await request.get(`/api/posts/${postId}/attachments`).expect(200);
    const found = listRes.body.items.find((a: { id: string }) => a.id === attachmentId);
    expect(found).toBeUndefined();
  });

  it('returns 404 when deleting non-existent attachment', async () => {
    const postId = await createPost();

    await request
      .delete(`/api/posts/${postId}/attachments/00000000-0000-0000-0000-000000000000`)
      .expect(404);
  });

  // ── Serve ──────────────────────────────────────────────────

  it('serves uploaded files', async () => {
    const postId = await createPost();

    const uploadRes = await request
      .post(`/api/posts/${postId}/attachments`)
      .attach('file', Buffer.from('serve-test-data'), { filename: 'serve.png', contentType: 'image/png' })
      .expect(201);

    const fileUrl = uploadRes.body.url;

    const res = await request.get(fileUrl).expect(200);
    expect(res.headers['content-type']).toContain('image/png');
    expect(res.body.length).toBeGreaterThan(0);
  });
});
