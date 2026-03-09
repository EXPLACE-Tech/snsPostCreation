import type { Connector, SocialPublisher, WebhookPayload, DeliveryResult, ConnectionCredentials, FetchFn } from './types.js';

export function formatDiscordPayload(payload: WebhookPayload) {
  return {
    content: `**${payload.title}**\n${payload.content}`,
  };
}

export class DiscordConnector implements Connector, SocialPublisher {
  constructor(private fetchFn: FetchFn = globalThis.fetch) {}

  // Legacy interface (unchanged)
  async send(webhookUrl: string, payload: WebhookPayload): Promise<DeliveryResult> {
    return this.doSend(webhookUrl, payload);
  }

  // New: SocialPublisher interface
  async publish(credentials: ConnectionCredentials, payload: WebhookPayload): Promise<DeliveryResult> {
    const url = credentials.webhookUrl || credentials.proxyUrl;
    if (!url) {
      return { success: false, statusCode: null, error: 'Missing webhookUrl or proxyUrl in credentials' };
    }
    return this.doSend(url, payload);
  }

  async validateCredentials(credentials: ConnectionCredentials): Promise<boolean> {
    const url = credentials.webhookUrl || credentials.proxyUrl;
    return !!url && url.startsWith('https://');
  }

  getCapabilities(): string[] {
    return ['publish'];
  }

  private async doSend(url: string, payload: WebhookPayload): Promise<DeliveryResult> {
    try {
      const res = await this.fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formatDiscordPayload(payload)),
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
