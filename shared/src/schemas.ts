import { z } from 'zod';

// ============================================================
// Enums
// ============================================================

export const PostStatus = z.enum([
  'draft',
  'review_requested',
  'approved',
  'scheduled',
  'published',
  'failed',
]);
export type PostStatus = z.infer<typeof PostStatus>;

export const ConnectorType = z.enum(['slack', 'discord', 'twitter', 'instagram']);
export type ConnectorType = z.infer<typeof ConnectorType>;

export const SourceType = z.enum(['manual', 'slack', 'discord', 'twitter', 'instagram']);
export type SourceType = z.infer<typeof SourceType>;

// ============================================================
// Post Inputs
// ============================================================

export const CreatePostInput = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).max(4000).optional(),
  prompt: z.string().min(1).max(4000).optional(),
  connectors: z.array(ConnectorType).min(1),
  sourceType: SourceType.optional().default('manual'),
  sourceRef: z.string().nullable().optional(),
}).refine(
  (d) => d.prompt || (d.title && d.content),
  { message: 'prompt または title+content が必要です' },
);
export type CreatePostInput = z.infer<typeof CreatePostInput>;

export const UpdatePostInput = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).max(4000).optional(),
  connectors: z.array(ConnectorType).min(1).optional(),
});
export type UpdatePostInput = z.infer<typeof UpdatePostInput>;

// ============================================================
// Post Responses
// ============================================================

export const PostResponse = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  prompt: z.string().nullable(),
  generatedContents: z.record(z.string()).nullable(),
  status: PostStatus,
  connectors: z.array(z.string()),
  sourceType: z.string(),
  sourceRef: z.string().nullable(),
  publishedAt: z.string().nullable(),
  scheduledAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PostResponse = z.infer<typeof PostResponse>;

export const PostListItem = PostResponse;
export type PostListItem = z.infer<typeof PostListItem>;

export const PostListResponse = z.object({
  items: z.array(PostListItem),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});
export type PostListResponse = z.infer<typeof PostListResponse>;

// ============================================================
// Workflow Inputs
// ============================================================

export const WorkflowAction = z.enum([
  'request_review',
  'approve',
  'reject',
  'publish',
  'schedule',
  'cancel_schedule',
]);
export type WorkflowAction = z.infer<typeof WorkflowAction>;

export const WorkflowCommentInput = z.object({
  comment: z.string().max(1000).optional(),
});
export type WorkflowCommentInput = z.infer<typeof WorkflowCommentInput>;

export const RejectInput = z.object({
  reason: z.string().min(1).max(1000),
});
export type RejectInput = z.infer<typeof RejectInput>;

// ============================================================
// Workflow Responses
// ============================================================

export const WorkflowEventResponse = z.object({
  id: z.string(),
  eventType: WorkflowAction,
  fromStatus: PostStatus,
  toStatus: PostStatus,
  reason: z.string().nullable(),
  actor: z.string(),
  createdAt: z.string(),
});
export type WorkflowEventResponse = z.infer<typeof WorkflowEventResponse>;

export const AttachmentResponse = z.object({
  id: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  url: z.string(),
});
export type AttachmentResponse = z.infer<typeof AttachmentResponse>;

export const PostDetailResponse = PostResponse.extend({
  workflowEvents: z.array(WorkflowEventResponse),
  attachments: z.array(AttachmentResponse),
});
export type PostDetailResponse = z.infer<typeof PostDetailResponse>;

export const WorkflowActionResponse = z.object({
  post: PostResponse,
  event: WorkflowEventResponse,
});
export type WorkflowActionResponse = z.infer<typeof WorkflowActionResponse>;

// ============================================================
// Connector Config
// ============================================================

export const ConnectorConfigInput = z.object({
  webhookUrl: z.string().url().refine((url) => url.startsWith('https://'), {
    message: 'Webhook URL must use HTTPS',
  }),
  channelName: z.string().optional(),
  enabled: z.boolean().optional(),
});
export type ConnectorConfigInput = z.infer<typeof ConnectorConfigInput>;

export const ConnectorConfigResponse = z.object({
  id: z.string(),
  type: z.string(),
  webhookUrl: z.string(),
  channelName: z.string().nullable(),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ConnectorConfigResponse = z.infer<typeof ConnectorConfigResponse>;

export const ConnectorTestResponse = z.object({
  success: z.boolean(),
  message: z.string(),
});
export type ConnectorTestResponse = z.infer<typeof ConnectorTestResponse>;

// ============================================================
// Publish
// ============================================================

export const PublishInput = z.object({
  endpointId: z.string().min(1),
});
export type PublishInput = z.infer<typeof PublishInput>;

export const DeliveryResultResponse = z.object({
  success: z.boolean(),
  provider: ConnectorType,
  endpointId: z.string(),
  statusCode: z.number().nullable(),
  error: z.string().nullable(),
});
export type DeliveryResultResponse = z.infer<typeof DeliveryResultResponse>;

export const PublishActionResponse = z.object({
  post: PostResponse,
  event: WorkflowEventResponse.nullable(),
  deliveryResult: DeliveryResultResponse,
});
export type PublishActionResponse = z.infer<typeof PublishActionResponse>;

// ============================================================
// Audit Log
// ============================================================

export const AuditLogResponse = z.object({
  id: z.string(),
  actor: z.string(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string().nullable(),
  detail: z.unknown(),
  createdAt: z.string(),
});
export type AuditLogResponse = z.infer<typeof AuditLogResponse>;

export const AuditLogListResponse = z.object({
  items: z.array(AuditLogResponse),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});
export type AuditLogListResponse = z.infer<typeof AuditLogListResponse>;

// ============================================================
// Broadcast Publish (一括公開)
// ============================================================

export const BroadcastPublishInput = z.object({
  providers: z.array(z.string()).optional(), // defaults to post's connectors
});
export type BroadcastPublishInput = z.infer<typeof BroadcastPublishInput>;

export const BroadcastDeliveryResult = z.object({
  connectionId: z.string(),
  connectionName: z.string(),
  provider: z.string(),
  success: z.boolean(),
  statusCode: z.number().nullable(),
  error: z.string().nullable(),
});
export type BroadcastDeliveryResult = z.infer<typeof BroadcastDeliveryResult>;

export const BroadcastPublishResponse = z.object({
  post: PostResponse,
  results: z.array(BroadcastDeliveryResult),
  summary: z.object({
    total: z.number(),
    succeeded: z.number(),
    failed: z.number(),
  }),
});
export type BroadcastPublishResponse = z.infer<typeof BroadcastPublishResponse>;

// ============================================================
// Schedule
// ============================================================

export const ScheduleInput = z.object({
  endpointId: z.string().min(1),
  scheduledAt: z.string().refine(
    (val) => {
      const d = new Date(val);
      return !isNaN(d.getTime()) && d.getTime() > Date.now();
    },
    { message: 'scheduledAt must be a valid future ISO date' },
  ),
});
export type ScheduleInput = z.infer<typeof ScheduleInput>;

// ============================================================
// Auth
// ============================================================

export const UserRole = z.enum(['author', 'reviewer', 'admin']);
export type UserRole = z.infer<typeof UserRole>;

export const RegisterInput = z.object({
  email: z.string().email().max(255),
  password: z.string().min(6).max(128),
  displayName: z.string().min(1).max(100),
  role: UserRole.optional().default('author'),
});
export type RegisterInput = z.infer<typeof RegisterInput>;

export const LoginInput = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginInput>;

export const UserResponse = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: UserRole,
  createdAt: z.string(),
});
export type UserResponse = z.infer<typeof UserResponse>;

export const AuthResponse = z.object({
  token: z.string(),
  user: UserResponse,
});
export type AuthResponse = z.infer<typeof AuthResponse>;

// ============================================================
// AI Generation
// ============================================================

export const UpdateGeneratedContentInput = z.object({
  platform: ConnectorType,
  content: z.string().min(1).max(4000),
});
export type UpdateGeneratedContentInput = z.infer<typeof UpdateGeneratedContentInput>;

export const GeneratedContentsResponse = z.object({
  generatedContents: z.record(z.string()),
});
export type GeneratedContentsResponse = z.infer<typeof GeneratedContentsResponse>;

// ============================================================
// Social Connections (新モデル)
// ============================================================

export const SocialProvider = z.enum([
  'x',
  'slack',
  'discord',
  'instagram',
  'facebook',
  'linkedin',
  'youtube',
  'note',
]);
export type SocialProvider = z.infer<typeof SocialProvider>;

export const ConnectionMethod = z.enum(['webhook', 'oauth', 'api_token', 'proxy']);
export type ConnectionMethod = z.infer<typeof ConnectionMethod>;

export const ConnectionStatus = z.enum(['active', 'invalid', 'needs_reauth', 'pending']);
export type ConnectionStatus = z.infer<typeof ConnectionStatus>;

export const CreateConnectionInput = z.object({
  provider: SocialProvider,
  connectionMethod: ConnectionMethod,
  displayName: z.string().min(1).max(100),
  credentials: z.record(z.string()),
  metadata: z.record(z.string()).optional(),
});
export type CreateConnectionInput = z.infer<typeof CreateConnectionInput>;

export const UpdateConnectionInput = z.object({
  displayName: z.string().min(1).max(100).optional(),
  credentials: z.record(z.string()).optional(),
  metadata: z.record(z.string()).optional(),
  enabled: z.boolean().optional(),
});
export type UpdateConnectionInput = z.infer<typeof UpdateConnectionInput>;

export const SocialConnectionResponse = z.object({
  id: z.string(),
  provider: SocialProvider,
  connectionMethod: ConnectionMethod,
  displayName: z.string(),
  status: ConnectionStatus,
  capabilities: z.array(z.string()),
  metadata: z.record(z.string()).nullable(),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SocialConnectionResponse = z.infer<typeof SocialConnectionResponse>;

// Provider ↔ Legacy ConnectorType 変換マップ
export const PROVIDER_TO_LEGACY_TYPE: Record<string, string> = {
  x: 'twitter',
  slack: 'slack',
  discord: 'discord',
  instagram: 'instagram',
};

export const LEGACY_TYPE_TO_PROVIDER: Record<string, string> = {
  twitter: 'x',
  slack: 'slack',
  discord: 'discord',
  instagram: 'instagram',
};

// ============================================================
// Error Response
// ============================================================

export const ErrorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
