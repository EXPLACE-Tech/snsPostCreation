import type { FastifyPluginAsync } from 'fastify';
import { eq } from 'drizzle-orm';
import { posts, postAttachments } from '../db/schema.js';
import { NotFoundError, ConflictError, ValidationError } from '../lib/errors.js';
import { GenerationService } from '../services/generation.service.js';
import { OllamaProvider } from '../services/ollama-provider.js';
import { resolveAIProviderConfig, type AIProvider } from '../services/ai-provider.js';
import { UpdateGeneratedContentInput } from 'shared';
import Anthropic from '@anthropic-ai/sdk';

function createProvider(): AIProvider {
  const config = resolveAIProviderConfig();

  if (config.provider === 'ollama') {
    return new OllamaProvider(
      config.ollamaBaseUrl || 'http://localhost:11434',
      config.ollamaModel || 'qwen2.5',
    );
  }

  if (!config.anthropicApiKey) {
    throw new ConflictError(
      'ANTHROPIC_API_KEY が設定されていません。' +
        'AI_PROVIDER=ollama を設定すれば無料のローカル LLM を使用できます。',
    );
  }
  return new GenerationService(config.anthropicApiKey, config.anthropicModel);
}

export const generationRoutes: FastifyPluginAsync = async (app) => {
  // POST /api/posts/:id/generate — AI 生成実行
  app.post<{ Params: { id: string } }>('/posts/:id/generate', async (request, reply) => {
    const { id } = request.params;

    const post = app.db.select().from(posts).where(eq(posts.id, id)).get();
    if (!post) throw new NotFoundError('Post not found');

    if (!post.prompt && !post.content) {
      throw new ValidationError('投稿にプロンプトまたは本文が設定されていません');
    }

    const attachments = app.db
      .select()
      .from(postAttachments)
      .where(eq(postAttachments.postId, id))
      .all();

    const provider = createProvider();

    // Warn if images present but provider doesn't support vision
    const imageAttachments = attachments.filter((a) => a.mimeType.startsWith('image/'));
    if (imageAttachments.length > 0 && !provider.supportsVision) {
      request.log.warn(
        `AI プロバイダー "${provider.name}" は画像入力をサポートしていません。テキストのみで生成します。`,
      );
    }

    let generatedContents;
    try {
      generatedContents = await provider.generate(post, attachments);
    } catch (err) {
      // Anthropic-specific errors
      if (err instanceof Anthropic.BadRequestError) {
        const msg =
          err.error && typeof err.error === 'object' && 'error' in err.error
            ? (err.error as { error?: { message?: string } }).error?.message
            : err.message;
        if (msg?.includes('credit balance')) {
          throw new ConflictError(
            'Anthropic API のクレジット残高が不足しています。console.anthropic.com でクレジットを購入してください。',
          );
        }
        throw new ConflictError(`Anthropic API エラー: ${msg || err.message}`);
      }
      if (err instanceof Anthropic.AuthenticationError) {
        throw new ConflictError(
          'Anthropic API キーが無効です。正しい API キーを .env に設定してください。',
        );
      }
      if (err instanceof Anthropic.RateLimitError) {
        throw new ConflictError(
          'Anthropic API のレート制限に達しました。しばらく待ってから再試行してください。',
        );
      }
      // Ollama connection error
      if (
        err instanceof TypeError ||
        (err instanceof Error && err.message.includes('ECONNREFUSED'))
      ) {
        throw new ConflictError(
          'Ollama サーバーに接続できません。Ollama が起動しているか確認してください (ollama serve)。',
        );
      }
      // Ollama API error (e.g., memory insufficient, model not found)
      if (err instanceof Error && err.message.includes('Ollama API エラー')) {
        const memMatch = err.message.match(/requires more system memory \(([^)]+)\) than is available \(([^)]+)\)/);
        if (memMatch) {
          throw new ConflictError(
            `メモリ不足です。モデルに ${memMatch[1]} 必要ですが、${memMatch[2]} しか空いていません。` +
              ' .env の OLLAMA_MODEL をより小さいモデル（例: qwen2.5:1.5b）に変更してください。',
          );
        }
        throw new ConflictError(err.message);
      }
      throw err;
    }

    // Save generated contents to post
    const now = new Date().toISOString();
    app.db
      .update(posts)
      .set({
        generatedContents: JSON.stringify(generatedContents),
        title: post.title || Object.values(generatedContents)[0]?.slice(0, 100) || post.title,
        content: post.content || Object.values(generatedContents)[0] || post.content,
        updatedAt: now,
      })
      .where(eq(posts.id, id))
      .run();

    return reply.send({ generatedContents });
  });

  // PATCH /api/posts/:id/generated-contents — プラットフォーム別個別編集
  app.patch<{ Params: { id: string }; Body: { platform: string; content: string } }>(
    '/posts/:id/generated-contents',
    async (request, reply) => {
      const { id } = request.params;
      const input = UpdateGeneratedContentInput.parse(request.body);

      const post = app.db.select().from(posts).where(eq(posts.id, id)).get();
      if (!post) throw new NotFoundError('Post not found');

      const connectors = JSON.parse(post.connectors) as string[];
      if (!connectors.includes(input.platform)) {
        throw new ValidationError(`この投稿は ${input.platform} をターゲットにしていません`);
      }

      const existing = post.generatedContents ? JSON.parse(post.generatedContents) : {};
      existing[input.platform] = input.content;

      const now = new Date().toISOString();
      app.db
        .update(posts)
        .set({
          generatedContents: JSON.stringify(existing),
          updatedAt: now,
        })
        .where(eq(posts.id, id))
        .run();

      return reply.send({ generatedContents: existing });
    },
  );
};
