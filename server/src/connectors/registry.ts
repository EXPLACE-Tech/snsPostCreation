import type { Connector, SocialPublisher, FetchFn } from './types.js';
import { SlackConnector } from './slack.js';
import { DiscordConnector } from './discord.js';
import { TwitterConnector } from './twitter.js';
import { InstagramConnector } from './instagram.js';

export class ConnectorRegistry {
  private connectors: Record<string, Connector & SocialPublisher>;

  constructor(fetchFn: FetchFn = globalThis.fetch) {
    const twitter = new TwitterConnector(fetchFn);
    this.connectors = {
      slack: new SlackConnector(fetchFn),
      discord: new DiscordConnector(fetchFn),
      twitter,
      x: twitter, // Alias: 'x' → same as 'twitter'
      instagram: new InstagramConnector(fetchFn),
    };
  }

  /** Legacy: get connector by type name (e.g. 'slack', 'twitter') */
  get(type: string): Connector | undefined {
    return this.connectors[type];
  }

  /** New: get SocialPublisher by provider name (e.g. 'slack', 'x') */
  getPublisher(provider: string): SocialPublisher | undefined {
    return this.connectors[provider];
  }
}
