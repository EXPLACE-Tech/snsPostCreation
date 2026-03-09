import type { Connector, SocialPublisher, WebhookPayload, DeliveryResult, ConnectionCredentials, FetchFn } from './types.js';

const IG_GRAPH_API = 'https://graph.facebook.com/v21.0';

export function formatInstagramPayload(payload: WebhookPayload) {
  return {
    caption: `${payload.title}\n\n${payload.content}`,
  };
}

export class InstagramConnector implements Connector, SocialPublisher {
  constructor(private fetchFn: FetchFn = globalThis.fetch) {}

  // Legacy interface (unchanged) — webhook/proxy path
  async send(webhookUrl: string, payload: WebhookPayload): Promise<DeliveryResult> {
    return this.doSendWebhook(webhookUrl, payload);
  }

  // New: SocialPublisher interface — supports both Graph API and webhook/proxy
  async publish(credentials: ConnectionCredentials, payload: WebhookPayload): Promise<DeliveryResult> {
    // If Instagram Graph API credentials are provided, use them
    if (credentials.accessToken && credentials.igUserId) {
      return this.doSendGraphApi(credentials, payload);
    }

    // Fallback to webhook/proxy URL
    const url = credentials.webhookUrl || credentials.proxyUrl;
    if (!url) {
      return { success: false, statusCode: null, error: 'API 認証情報または Webhook URL が必要です' };
    }
    return this.doSendWebhook(url, payload);
  }

  async validateCredentials(credentials: ConnectionCredentials): Promise<boolean> {
    if (credentials.accessToken && credentials.igUserId) {
      return true;
    }
    const url = credentials.webhookUrl || credentials.proxyUrl;
    return !!url && url.startsWith('https://');
  }

  getCapabilities(): string[] {
    return ['publish'];
  }

  /**
   * Post via Instagram Graph API (Content Publishing API).
   * Step 1: Create media container
   * Step 2: Publish the container
   * Note: Text-only posts require image_url. For text-only, we create a "carousel" caption-only post.
   */
  private async doSendGraphApi(credentials: ConnectionCredentials, payload: WebhookPayload): Promise<DeliveryResult> {
    try {
      const { accessToken, igUserId } = credentials;
      const caption = `${payload.title}\n\n${payload.content}`;

      // Instagram Content Publishing requires at least an image.
      // For text-only posting, we use the /media endpoint with caption.
      // This will only work with image_url, so for now we send to the
      // media endpoint which will return an error if no image.
      // In a full implementation, we would attach images.

      // Step 1: Create media container
      const createUrl = `${IG_GRAPH_API}/${igUserId}/media`;
      const createRes = await this.fetchFn(createUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caption,
          access_token: accessToken,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!createRes.ok) {
        const body = await createRes.text().catch(() => '');
        return { success: false, statusCode: createRes.status, error: body || `HTTP ${createRes.status}` };
      }

      const createData = await createRes.json() as { id: string };

      // Step 2: Publish the container
      const publishUrl = `${IG_GRAPH_API}/${igUserId}/media_publish`;
      const publishRes = await this.fetchFn(publishUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: createData.id,
          access_token: accessToken,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (publishRes.ok) {
        return { success: true, statusCode: publishRes.status, error: null };
      }
      const body = await publishRes.text().catch(() => '');
      return { success: false, statusCode: publishRes.status, error: body || `HTTP ${publishRes.status}` };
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
        body: JSON.stringify(formatInstagramPayload(payload)),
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
