import type { Connector, SocialPublisher, WebhookPayload, DeliveryResult, ConnectionCredentials, FetchFn } from './types.js';
import { generateOAuth1Header } from '../lib/oauth1.js';

const TWITTER_API_URL = 'https://api.twitter.com/2/tweets';

export function formatTwitterPayload(payload: WebhookPayload) {
  return {
    text: `📢 ${payload.title}\n${payload.content}`,
  };
}

export class TwitterConnector implements Connector, SocialPublisher {
  constructor(private fetchFn: FetchFn = globalThis.fetch) {}

  // Legacy interface (unchanged) — webhook/proxy path
  async send(webhookUrl: string, payload: WebhookPayload): Promise<DeliveryResult> {
    return this.doSendWebhook(webhookUrl, payload);
  }

  // New: SocialPublisher interface — supports both API token and webhook/proxy
  async publish(credentials: ConnectionCredentials, payload: WebhookPayload): Promise<DeliveryResult> {
    // If API credentials are provided, use Twitter API v2 directly
    if (credentials.apiKey && credentials.apiSecret && credentials.accessToken && credentials.accessTokenSecret) {
      return this.doSendApi(credentials, payload);
    }

    // Fallback to webhook/proxy URL
    const url = credentials.webhookUrl || credentials.proxyUrl;
    if (!url) {
      return { success: false, statusCode: null, error: 'API 認証情報または Webhook URL が必要です' };
    }
    return this.doSendWebhook(url, payload);
  }

  async validateCredentials(credentials: ConnectionCredentials): Promise<boolean> {
    // API token credentials
    if (credentials.apiKey && credentials.apiSecret && credentials.accessToken && credentials.accessTokenSecret) {
      return true;
    }
    // Webhook/proxy URL
    const url = credentials.webhookUrl || credentials.proxyUrl;
    return !!url && url.startsWith('https://');
  }

  getCapabilities(): string[] {
    return ['publish'];
  }

  /** Post via Twitter API v2 with OAuth 1.0a */
  private async doSendApi(credentials: ConnectionCredentials, payload: WebhookPayload): Promise<DeliveryResult> {
    try {
      const tweetBody = formatTwitterPayload(payload);
      const authHeader = generateOAuth1Header('POST', TWITTER_API_URL, {
        apiKey: credentials.apiKey!,
        apiSecret: credentials.apiSecret!,
        accessToken: credentials.accessToken!,
        accessTokenSecret: credentials.accessTokenSecret!,
      });

      const res = await this.fetchFn(TWITTER_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(tweetBody),
        signal: AbortSignal.timeout(15_000),
      });

      if (res.ok) {
        return { success: true, statusCode: res.status, error: null };
      }
      const body = await res.text().catch(() => '');
      return { success: false, statusCode: res.status, error: body || `HTTP ${res.status}` };
    } catch (err) {
      return { success: false, statusCode: null, error: (err as Error).message };
    }
  }

  /** Post via webhook or proxy URL (legacy path) */
  private async doSendWebhook(url: string, payload: WebhookPayload): Promise<DeliveryResult> {
    try {
      const res = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formatTwitterPayload(payload)),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        return { success: true, statusCode: res.status, error: null };
      }
      const body = await res.text().catch(() => '');
      return { success: false, statusCode: res.status, error: body || `HTTP ${res.status}` };
    } catch (err) {
      return { success: false, statusCode: null, error: (err as Error).message };
    }
  }
}
