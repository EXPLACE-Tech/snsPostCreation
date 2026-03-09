export interface WebhookPayload {
  title: string;
  content: string;
  mediaUrls?: string[];
}

export interface DeliveryResult {
  success: boolean;
  statusCode: number | null;
  error: string | null;
}

export interface Connector {
  send(webhookUrl: string, payload: WebhookPayload): Promise<DeliveryResult>;
}

// ── Social Connection model ──────────────────────────────

export interface ConnectionCredentials {
  webhookUrl?: string;
  proxyUrl?: string;
  accessToken?: string;
  refreshToken?: string;
  apiKey?: string;
  apiSecret?: string;
  [key: string]: string | undefined;
}

export interface SocialPublisher {
  publish(credentials: ConnectionCredentials, payload: WebhookPayload): Promise<DeliveryResult>;
  validateCredentials(credentials: ConnectionCredentials): Promise<boolean>;
  getCapabilities(): string[];
}

export type FetchFn = typeof globalThis.fetch;
