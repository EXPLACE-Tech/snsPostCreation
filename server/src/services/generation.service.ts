import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import type { postAttachments, posts } from '../db/schema.js';
import type { AIProvider } from './ai-provider.js';
import {
  buildSystemPrompt,
  buildUserPrompt,
  parseGeneratedJSON,
} from './generation-shared.js';

export type { GeneratedContents } from './generation-shared.js';

type Post = typeof posts.$inferSelect;
type Attachment = typeof postAttachments.$inferSelect;

export class GenerationService implements AIProvider {
  readonly name = 'anthropic' as const;
  readonly supportsVision = true;
  private client: Anthropic;
  private model: string;

  constructor(apiKey: string, model?: string) {
    this.client = new Anthropic({ apiKey });
    this.model = model || 'claude-sonnet-4-20250514';
  }

  async generate(post: Post, attachments: Attachment[]) {
    const connectors = JSON.parse(post.connectors) as string[];
    const prompt = post.prompt || post.content;

    if (!prompt) {
      throw new Error('投稿にプロンプトまたは本文が設定されていません');
    }

    const systemPrompt = buildSystemPrompt(connectors);

    // Build message content (Anthropic-specific: supports vision)
    const content: Anthropic.MessageCreateParams['messages'][0]['content'] = [];

    for (const att of attachments) {
      if (att.mimeType.startsWith('image/') && fs.existsSync(att.storagePath)) {
        const fileData = fs.readFileSync(att.storagePath);
        const base64 = fileData.toString('base64');
        const mediaType = att.mimeType as
          | 'image/jpeg'
          | 'image/png'
          | 'image/gif'
          | 'image/webp';
        content.push({
          type: 'image',
          source: { type: 'base64', media_type: mediaType, data: base64 },
        });
      }
    }

    content.push({
      type: 'text',
      text: buildUserPrompt(connectors, prompt),
    });

    const response = await this.client.messages.create({
      model: this.model,
      max_tokens: 2000,
      system: systemPrompt,
      messages: [{ role: 'user', content }],
    });

    const textBlock = response.content.find((c) => c.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      throw new Error('AI からテキスト応答を取得できませんでした');
    }

    return parseGeneratedJSON(textBlock.text, connectors, prompt);
  }
}
