import type { posts, postAttachments } from '../db/schema.js';
import type { AIProvider } from './ai-provider.js';
import type { GeneratedContents } from './generation-shared.js';
import { buildSystemPrompt, buildUserPrompt, parseGeneratedJSON } from './generation-shared.js';

type Post = typeof posts.$inferSelect;
type Attachment = typeof postAttachments.$inferSelect;

export class OllamaProvider implements AIProvider {
  readonly name = 'ollama' as const;
  readonly supportsVision = false;

  constructor(
    private baseUrl: string,
    private model: string,
  ) {}

  async generate(post: Post, _attachments: Attachment[]): Promise<GeneratedContents> {
    const connectors = JSON.parse(post.connectors) as string[];
    const prompt = post.prompt || post.content;

    if (!prompt) {
      throw new Error('投稿にプロンプトまたは本文が設定されていません');
    }

    const systemPrompt = buildSystemPrompt(connectors);
    const userPrompt = buildUserPrompt(connectors, prompt);

    const response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.7,
        stream: false,
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`Ollama API エラー (${response.status}): ${errBody}`);
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };

    const text = data.choices?.[0]?.message?.content;
    if (!text) {
      throw new Error('Ollama からテキスト応答を取得できませんでした');
    }

    return parseGeneratedJSON(text, connectors, prompt);
  }
}
