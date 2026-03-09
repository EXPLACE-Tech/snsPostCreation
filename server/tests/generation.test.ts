import { describe, it, expect, beforeAll, afterAll, vi, beforeEach } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

// Mock the Anthropic SDK
vi.mock('@anthropic-ai/sdk', () => {
  const MockAnthropic = vi.fn().mockImplementation(() => ({
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              slack: 'Slack 向けの投稿文です 🎉',
              discord: 'Discord 向けの投稿文です **太字**',
              twitter: 'Twitter 向け #テスト #AI',
              instagram: 'Instagram キャプション ✨ #post #sns',
            }),
          },
        ],
      }),
    },
  }));
  return { default: MockAnthropic };
});

describe('AI Generation API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;
  const originalApiKey = process.env.ANTHROPIC_API_KEY;
  const originalProvider = process.env.AI_PROVIDER;

  beforeAll(async () => {
    process.env.ANTHROPIC_API_KEY = 'test-api-key';
    process.env.AI_PROVIDER = 'anthropic';
    app = await setupTestApp();
    request = supertest(app.server);
  });

  afterAll(async () => {
    process.env.ANTHROPIC_API_KEY = originalApiKey;
    process.env.AI_PROVIDER = originalProvider;
    await app.close();
  });

  // ── POST /api/posts/:id/generate ────────────────────────────

  describe('POST /api/posts/:id/generate', () => {
    it('generates content for all target platforms', async () => {
      // Create a prompt-based post targeting slack and twitter
      const postRes = await request
        .post('/api/posts')
        .send({ prompt: '新商品のリリースをお知らせする投稿', connectors: ['slack', 'twitter'] })
        .expect(201);
      const postId = postRes.body.id;

      const res = await request
        .post(`/api/posts/${postId}/generate`)
        .send({})
        .expect(200);

      expect(res.body.generatedContents).toBeDefined();
      expect(res.body.generatedContents.slack).toBeDefined();
      expect(res.body.generatedContents.twitter).toBeDefined();
    });

    it('generates content for a legacy title+content post', async () => {
      const postRes = await request
        .post('/api/posts')
        .send({ title: 'Legacy Post', content: 'Legacy content text', connectors: ['discord'] })
        .expect(201);
      const postId = postRes.body.id;

      const res = await request
        .post(`/api/posts/${postId}/generate`)
        .send({})
        .expect(200);

      expect(res.body.generatedContents).toBeDefined();
      expect(res.body.generatedContents.discord).toBeDefined();
    });

    it('saves generated contents to the post', async () => {
      const postRes = await request
        .post('/api/posts')
        .send({ prompt: 'テスト投稿', connectors: ['slack'] })
        .expect(201);
      const postId = postRes.body.id;

      await request.post(`/api/posts/${postId}/generate`).send({}).expect(200);

      // Verify the post now has generatedContents
      const detail = await request.get(`/api/posts/${postId}`).expect(200);
      expect(detail.body.generatedContents).toBeDefined();
      expect(detail.body.generatedContents.slack).toBeDefined();
    });

    it('returns 404 for non-existent post', async () => {
      await request
        .post('/api/posts/00000000-0000-0000-0000-000000000000/generate')
        .send({})
        .expect(404);
    });

    it('returns 409 when ANTHROPIC_API_KEY is not set and AI_PROVIDER=anthropic', async () => {
      const savedKey = process.env.ANTHROPIC_API_KEY;
      const savedProvider = process.env.AI_PROVIDER;
      delete process.env.ANTHROPIC_API_KEY;
      process.env.AI_PROVIDER = 'anthropic';

      const postRes = await request
        .post('/api/posts')
        .send({ prompt: 'テスト', connectors: ['slack'] })
        .expect(201);
      const postId = postRes.body.id;

      const res = await request
        .post(`/api/posts/${postId}/generate`)
        .send({})
        .expect(409);

      expect(res.body.error.code).toBe('CONFLICT');

      process.env.ANTHROPIC_API_KEY = savedKey;
      process.env.AI_PROVIDER = savedProvider;
    });
  });

  // ── PATCH /api/posts/:id/generated-contents ─────────────────

  describe('PATCH /api/posts/:id/generated-contents', () => {
    it('updates a specific platform content', async () => {
      // Create post, generate, then update
      const postRes = await request
        .post('/api/posts')
        .send({ prompt: '編集テスト', connectors: ['slack', 'twitter'] })
        .expect(201);
      const postId = postRes.body.id;

      await request.post(`/api/posts/${postId}/generate`).send({}).expect(200);

      const res = await request
        .patch(`/api/posts/${postId}/generated-contents`)
        .send({ platform: 'slack', content: '手動で編集した Slack 投稿文' })
        .expect(200);

      expect(res.body.generatedContents.slack).toBe('手動で編集した Slack 投稿文');
      // twitter should be untouched
      expect(res.body.generatedContents.twitter).toBeDefined();
    });

    it('rejects editing for a platform not in connectors', async () => {
      const postRes = await request
        .post('/api/posts')
        .send({ prompt: 'Slack のみ', connectors: ['slack'] })
        .expect(201);
      const postId = postRes.body.id;

      const res = await request
        .patch(`/api/posts/${postId}/generated-contents`)
        .send({ platform: 'discord', content: 'Should fail' })
        .expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for non-existent post', async () => {
      await request
        .patch('/api/posts/00000000-0000-0000-0000-000000000000/generated-contents')
        .send({ platform: 'slack', content: 'test' })
        .expect(404);
    });
  });

  // ── Prompt-based post creation ──────────────────────────────

  describe('Prompt-based post creation', () => {
    it('creates a post with prompt (no title/content)', async () => {
      const res = await request
        .post('/api/posts')
        .send({ prompt: 'AI で投稿を生成', connectors: ['slack', 'instagram'] })
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.prompt).toBe('AI で投稿を生成');
      expect(res.body.status).toBe('draft');
      expect(res.body.connectors).toContain('slack');
      expect(res.body.connectors).toContain('instagram');
    });

    it('still accepts legacy title+content format', async () => {
      const res = await request
        .post('/api/posts')
        .send({ title: 'Legacy', content: 'Still works', connectors: ['slack'] })
        .expect(201);

      expect(res.body.title).toBe('Legacy');
      expect(res.body.content).toBe('Still works');
      expect(res.body.prompt).toBeNull();
    });

    it('rejects post without prompt and without title+content', async () => {
      await request
        .post('/api/posts')
        .send({ connectors: ['slack'] })
        .expect(400);
    });
  });
});
