import type {
  PostListResponse,
  PostDetailResponse,
  PostResponse,
  CreatePostInput,
  UpdatePostInput,
  WorkflowActionResponse,
  PublishActionResponse,
  BroadcastPublishResponse,
  AuthResponse,
  UserResponse,
  LoginInput,
  AttachmentResponse,
  GeneratedContentsResponse,
  SocialConnectionResponse,
  CreateConnectionInput,
  UpdateConnectionInput,
} from 'shared';

// ── Auth token management ─────────────────────────────────

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

// ── Error handling ────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string>),
  };

  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(`/api${path}`, {
    ...init,
    headers,
  });

  if (res.status === 204) return undefined as T;

  const body = await res.json();

  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'UNKNOWN',
      err?.message ?? `Request failed (${res.status})`,
    );
  }

  return body as T;
}

// ── Posts ──────────────────────────────────────────────────

export function getPosts(status?: string): Promise<PostListResponse> {
  const qs = status ? `?status=${status}` : '';
  return request<PostListResponse>(`/posts${qs}`);
}

export function getPost(id: string): Promise<PostDetailResponse> {
  return request<PostDetailResponse>(`/posts/${id}`);
}

export function createPost(input: CreatePostInput): Promise<PostResponse> {
  return request<PostResponse>('/posts', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updatePost(id: string, input: UpdatePostInput): Promise<PostResponse> {
  return request<PostResponse>(`/posts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deletePost(id: string): Promise<void> {
  return request<void>(`/posts/${id}`, { method: 'DELETE' });
}

// ── Workflow ──────────────────────────────────────────────

export function publishPost(
  id: string,
  endpointId: string,
): Promise<PublishActionResponse> {
  return request<PublishActionResponse>(`/posts/${id}/actions/publish`, {
    method: 'POST',
    body: JSON.stringify({ endpointId }),
  });
}

export function broadcastPublish(
  id: string,
  providers?: string[],
): Promise<BroadcastPublishResponse> {
  return request<BroadcastPublishResponse>(`/posts/${id}/actions/publish-all`, {
    method: 'POST',
    body: JSON.stringify({ providers }),
  });
}

export function schedulePost(
  id: string,
  endpointId: string,
  scheduledAt: string,
): Promise<WorkflowActionResponse> {
  return request<WorkflowActionResponse>(`/posts/${id}/actions/schedule`, {
    method: 'POST',
    body: JSON.stringify({ endpointId, scheduledAt }),
  });
}

export function cancelSchedule(id: string): Promise<WorkflowActionResponse> {
  return request<WorkflowActionResponse>(`/posts/${id}/actions/cancel-schedule`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ── Auth ─────────────────────────────────────────────────

export function loginUser(input: LoginInput): Promise<AuthResponse> {
  return request<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getCurrentUser(): Promise<UserResponse> {
  return request<UserResponse>('/auth/me');
}

// ── Attachments ─────────────────────────────────────────

export async function uploadAttachment(postId: string, file: File): Promise<AttachmentResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const headers: Record<string, string> = {};
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }

  const res = await fetch(`/api/posts/${postId}/attachments`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const body = await res.json();
  if (!res.ok) {
    const err = body?.error;
    throw new ApiError(res.status, err?.code ?? 'UNKNOWN', err?.message ?? 'Upload failed');
  }
  return body as AttachmentResponse;
}

export function deleteAttachment(postId: string, attachmentId: string): Promise<void> {
  return request<void>(`/posts/${postId}/attachments/${attachmentId}`, { method: 'DELETE' });
}

// ── AI Generation ───────────────────────────────────────

export function generateContents(postId: string): Promise<GeneratedContentsResponse> {
  return request<GeneratedContentsResponse>(`/posts/${postId}/generate`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function updateGeneratedContent(
  postId: string,
  platform: string,
  content: string,
): Promise<GeneratedContentsResponse> {
  return request<GeneratedContentsResponse>(`/posts/${postId}/generated-contents`, {
    method: 'PATCH',
    body: JSON.stringify({ platform, content }),
  });
}

// ── Social Connections ──────────────────────────────────

export async function getConnections(): Promise<SocialConnectionResponse[]> {
  const res = await request<{ items: SocialConnectionResponse[] }>('/connections');
  return res.items;
}

export function getConnection(id: string): Promise<SocialConnectionResponse> {
  return request<SocialConnectionResponse>(`/connections/${id}`);
}

export function createConnection(input: CreateConnectionInput): Promise<SocialConnectionResponse> {
  return request<SocialConnectionResponse>('/connections', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateConnection(
  id: string,
  input: UpdateConnectionInput,
): Promise<SocialConnectionResponse> {
  return request<SocialConnectionResponse>(`/connections/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteConnection(id: string): Promise<void> {
  return request<void>(`/connections/${id}`, { method: 'DELETE' });
}

export function testConnection(id: string): Promise<{ success: boolean; message: string }> {
  return request<{ success: boolean; message: string }>(`/connections/${id}/test`, {
    method: 'POST',
  });
}
