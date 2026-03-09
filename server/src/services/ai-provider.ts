import type { posts, postAttachments } from '../db/schema.js';
import type { GeneratedContents } from './generation-shared.js';

type Post = typeof posts.$inferSelect;
type Attachment = typeof postAttachments.$inferSelect;

export type { GeneratedContents } from './generation-shared.js';

export interface AIProvider {
  readonly name: string;
  readonly supportsVision: boolean;
  generate(post: Post, attachments: Attachment[]): Promise<GeneratedContents>;
}

export interface AIProviderConfig {
  provider: 'anthropic' | 'ollama';
  anthropicApiKey?: string;
  anthropicModel?: string;
  ollamaBaseUrl?: string;
  ollamaModel?: string;
}

export function resolveAIProviderConfig(): AIProviderConfig {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const explicitProvider = process.env.AI_PROVIDER;

  if (explicitProvider === 'ollama') {
    return {
      provider: 'ollama',
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
      ollamaModel: process.env.OLLAMA_MODEL || 'qwen2.5',
    };
  }

  if (explicitProvider === 'anthropic' || anthropicKey) {
    return {
      provider: 'anthropic',
      anthropicApiKey: anthropicKey,
      anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
    };
  }

  // Default: Ollama (free)
  return {
    provider: 'ollama',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
    ollamaModel: process.env.OLLAMA_MODEL || 'qwen2.5',
  };
}
