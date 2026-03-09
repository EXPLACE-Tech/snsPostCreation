import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ============================================================
// posts - 投稿本体
// ============================================================
export const posts = sqliteTable(
  'posts',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    status: text('status', {
      enum: ['draft', 'review_requested', 'approved', 'scheduled', 'published', 'failed'],
    })
      .notNull()
      .default('draft'),
    connectors: text('connectors').notNull().default('[]'), // JSON array
    sourceType: text('source_type').notNull().default('manual'),
    prompt: text('prompt'),
    generatedContents: text('generated_contents'), // JSON: { slack?: string, discord?: string, ... }
    sourceRef: text('source_ref'),
    publishedAt: text('published_at'),
    scheduledAt: text('scheduled_at'),
    scheduledEndpointId: text('scheduled_endpoint_id'),
    createdBy: text('created_by'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('idx_posts_status').on(table.status),
    index('idx_posts_created_at').on(table.createdAt),
    index('idx_posts_scheduled_at').on(table.scheduledAt),
  ],
);

// ============================================================
// workflow_events - 状態遷移ログ
// ============================================================
export const workflowEvents = sqliteTable(
  'workflow_events',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    action: text('action', {
      enum: ['request_review', 'approve', 'reject', 'publish', 'schedule', 'cancel_schedule'],
    }).notNull(),
    fromStatus: text('from_status').notNull(),
    toStatus: text('to_status').notNull(),
    actor: text('actor').notNull().default('user'),
    comment: text('comment'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('idx_workflow_events_post_id').on(table.postId),
    index('idx_workflow_events_created_at').on(table.createdAt),
  ],
);

// ============================================================
// connector_configs - Webhook 設定
// ============================================================
export const connectorConfigs = sqliteTable('connector_configs', {
  id: text('id').primaryKey(),
  type: text('type', { enum: ['slack', 'discord', 'twitter', 'instagram'] }).notNull().unique(),
  webhookUrl: text('webhook_url').notNull(),
  channelName: text('channel_name'),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ============================================================
// publish_results - 公開実行の結果
// ============================================================
export const publishResults = sqliteTable(
  'publish_results',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    connectorType: text('connector_type', {
      enum: ['slack', 'discord', 'twitter', 'instagram'],
    }).notNull(),
    success: integer('success', { mode: 'boolean' }).notNull(),
    responseBody: text('response_body'),
    errorMessage: text('error_message'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index('idx_publish_results_post_id').on(table.postId)],
);

// ============================================================
// post_attachments - 投稿の添付ファイル
// ============================================================
export const postAttachments = sqliteTable(
  'post_attachments',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    storagePath: text('storage_path').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index('idx_post_attachments_post_id').on(table.postId)],
);

// ============================================================
// social_connections - SNS 接続 (新モデル)
// ============================================================
export const socialConnections = sqliteTable(
  'social_connections',
  {
    id: text('id').primaryKey(),
    provider: text('provider', {
      enum: [
        'x',
        'slack',
        'discord',
        'instagram',
        'facebook',
        'linkedin',
        'youtube',
        'note',
      ],
    }).notNull(),
    connectionMethod: text('connection_method', {
      enum: ['webhook', 'oauth', 'api_token', 'proxy'],
    }).notNull(),
    displayName: text('display_name').notNull(),
    credentialsEncrypted: text('credentials_encrypted').notNull(),
    status: text('status', {
      enum: ['active', 'invalid', 'needs_reauth', 'pending'],
    })
      .notNull()
      .default('active'),
    capabilities: text('capabilities').notNull().default('["publish"]'),
    metadata: text('metadata'), // JSON
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    legacyConnectorConfigId: text('legacy_connector_config_id'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('idx_social_connections_provider').on(table.provider),
    index('idx_social_connections_status').on(table.status),
  ],
);

// ============================================================
// audit_logs - 監査ログ
// ============================================================
export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actor: text('actor').notNull().default('user'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    detail: text('detail'), // JSON
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('idx_audit_logs_resource').on(table.resourceType, table.resourceId),
    index('idx_audit_logs_created_at').on(table.createdAt),
    index('idx_audit_logs_action').on(table.action),
  ],
);

// ============================================================
// users - ユーザー (JWT 認証用)
// ============================================================
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    role: text('role', { enum: ['author', 'reviewer', 'admin'] })
      .notNull()
      .default('author'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [uniqueIndex('idx_users_email').on(table.email)],
);
