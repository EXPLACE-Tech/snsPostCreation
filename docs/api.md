# API エンドポイント設計

Base URL: `/api`

全エンドポイント共通:
- Content-Type: `application/json`
- 認証: MVP では不要。将来 `Authorization: Bearer <token>` ヘッダーを追加予定。
- レスポンスの共通エンベロープ: 使わない (リソースを直接返す)。エラーのみ共通形式。

## 共通エラーレスポンス

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "body is required",
    "details": {}
  }
}
```

| HTTP Status | code | 用途 |
|-------------|------|------|
| 400 | VALIDATION_ERROR | リクエストバリデーション失敗 |
| 404 | NOT_FOUND | リソースが存在しない |
| 409 | CONFLICT | 状態遷移の前提条件を満たさない |
| 500 | INTERNAL_ERROR | サーバ内部エラー |

---

## 1. Posts (投稿)

### POST /api/posts

投稿を新規作成する。ステータスは `draft` 固定。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| title | string | Yes | 投稿タイトル (1-200文字) |
| content | string | Yes | 投稿本文 (1-4000文字) |
| connectors | string[] | Yes | 投稿先 `["slack"]`, `["discord"]`, `["slack","discord"]` |
| sourceType | string | No | 投稿元種別: `manual` (default), `slack`, `discord` |
| sourceRef | string | No | 投稿元の参照 ID (Slack message ID 等) |

```json
{
  "title": "新機能リリースのお知らせ",
  "content": "v1.0 をリリースしました。",
  "connectors": ["slack", "discord"]
}
```

**Response: 201 Created**

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "新機能リリースのお知らせ",
  "content": "v1.0 をリリースしました。",
  "status": "draft",
  "connectors": ["slack", "discord"],
  "sourceType": "manual",
  "sourceRef": null,
  "publishedAt": null,
  "createdAt": "2026-03-05T12:00:00.000Z",
  "updatedAt": "2026-03-05T12:00:00.000Z"
}
```

**Errors:** 400 (バリデーション失敗)

---

### GET /api/posts

投稿一覧を取得する。

**Query Parameters:**

| パラメータ | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| status | string | No | フィルタ: `draft`, `review_requested`, `approved`, `published`, `failed` |
| limit | number | No | 取得件数 (default: 50, max: 100) |
| offset | number | No | オフセット (default: 0) |

**Response: 200 OK**

```json
{
  "items": [
    {
      "id": "550e8400-...",
      "title": "新機能リリースのお知らせ",
      "content": "v1.0 をリリースしました。",
      "status": "draft",
      "connectors": ["slack", "discord"],
      "sourceType": "manual",
      "sourceRef": null,
      "publishedAt": null,
      "createdAt": "2026-03-05T12:00:00.000Z",
      "updatedAt": "2026-03-05T12:00:00.000Z"
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```

---

### GET /api/posts/:id

投稿詳細を取得する。workflowEvents を含む。

**Response: 200 OK**

```json
{
  "id": "550e8400-...",
  "title": "新機能リリースのお知らせ",
  "content": "v1.0 をリリースしました。",
  "status": "review_requested",
  "connectors": ["slack", "discord"],
  "sourceType": "manual",
  "sourceRef": null,
  "publishedAt": null,
  "createdAt": "2026-03-05T12:00:00.000Z",
  "updatedAt": "2026-03-05T12:00:00.000Z",
  "workflowEvents": [
    {
      "id": "...",
      "eventType": "request_review",
      "fromStatus": "draft",
      "toStatus": "review_requested",
      "reason": null,
      "actor": "system",
      "createdAt": "2026-03-05T12:01:00.000Z"
    }
  ]
}
```

workflowEvents は `createdAt` 昇順 (古い順) で返される。

**Errors:** 404

---

### PATCH /api/posts/:id

投稿を更新する。`draft`, `review_requested`, `failed` 状態でのみ可能。
`review_requested` 状態で更新した場合、ステータスは `draft` に戻る。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| title | string | No | 投稿タイトル (1-200文字) |
| content | string | No | 投稿本文 (1-4000文字) |
| connectors | string[] | No | 投稿先 |

**Response: 200 OK** (更新後の Post オブジェクト)

**Errors:** 400, 404, 409 (`approved` / `published` 状態での更新)

---

### DELETE /api/posts/:id

投稿を削除する。`draft` 状態でのみ可能。

**Response: 204 No Content**

**Errors:** 404, 409 (`draft` 以外での削除)

---

## 2. Workflow Actions (ワークフロー)

すべてのワークフローアクションは `POST /api/posts/:id/actions/:action` の形式。

### POST /api/posts/:id/actions/request-review

Draft → ReviewRequested に遷移する。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| comment | string | No | レビュー依頼時のコメント (max 1000文字) |

**前提条件:**
- status が `draft` であること
- body が空でないこと
- connectors が1つ以上選択されていること

**Response: 200 OK**

```json
{
  "post": { "...updated post..." },
  "event": {
    "id": "...",
    "action": "request_review",
    "fromStatus": "draft",
    "toStatus": "review_requested",
    "actor": "user",
    "comment": null,
    "createdAt": "..."
  }
}
```

**Errors:** 404, 409 (status が draft でない / バリデーション失敗)

---

### POST /api/posts/:id/actions/approve

ReviewRequested → Approved に遷移する。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| comment | string | No | 承認コメント (max 1000文字) |

**前提条件:**
- status が `review_requested` であること

**Response: 200 OK** (同上形式)

**Errors:** 404, 409

---

### POST /api/posts/:id/actions/reject

ReviewRequested → Draft に差し戻す。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| reason | string | Yes | 差し戻し理由 (1-1000文字) |

**前提条件:**
- status が `review_requested` であること

**Response: 200 OK** (同上形式。event.comment に reason が入る)

**Errors:** 400 (reason 未入力), 404, 409

---

### POST /api/posts/:id/actions/publish

Approved → Published に遷移する。指定されたエンドポイントへ Webhook 送信を実行する。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| endpointId | string | Yes | コネクタ設定の ID (PUT /api/connectors/:type で取得) |

**前提条件:**
- status が `approved` であること
- endpointId のコネクタ設定が存在し、有効であること
- コネクタの type が投稿の connectors に含まれること

**Response: 200 OK** (送信成功時)

```json
{
  "post": { "...updated post with publishedAt, status: published..." },
  "event": {
    "id": "...",
    "eventType": "publish",
    "fromStatus": "approved",
    "toStatus": "published",
    "reason": null,
    "actor": "system",
    "createdAt": "..."
  },
  "deliveryResult": {
    "success": true,
    "provider": "slack",
    "endpointId": "...",
    "statusCode": 200,
    "error": null
  }
}
```

**送信失敗時: 200 OK** (ステータスは `approved` のまま。リトライ可能)

```json
{
  "post": { "...status remains approved..." },
  "event": null,
  "deliveryResult": {
    "success": false,
    "provider": "slack",
    "endpointId": "...",
    "statusCode": 404,
    "error": "Not Found"
  }
}
```

**失敗時の方針:** 送信失敗時は status を approved のまま維持し、publish_results に失敗記録を残す。ユーザーは再度 publish を呼び出してリトライできる。

**Errors:** 404 (post/endpoint 不存在), 409 (status が approved でない / endpoint 無効 / provider 不一致)

---

## 3. Connectors (コネクタ設定)

### GET /api/connectors

登録済みコネクタ一覧を取得する。

**Response: 200 OK**

```json
{
  "items": [
    {
      "type": "slack",
      "webhookUrl": "https://hooks.slack.com/services/...",
      "channelName": "#general",
      "enabled": true,
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

---

### GET /api/connectors/:type

コネクタ設定の詳細を取得する。`:type` は `slack` または `discord`。

**Response: 200 OK** (単一コネクタオブジェクト)

**Errors:** 404

---

### PUT /api/connectors/:type

コネクタの Webhook URL を登録/更新する (Upsert)。

**Request Body:**

| フィールド | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| webhookUrl | string | Yes | Webhook URL (https:// で始まること) |
| channelName | string | No | チャンネル表示名 (メモ用) |
| enabled | boolean | No | 有効/無効 (default: true) |

**Response: 200 OK** (更新後のコネクタオブジェクト)

**Errors:** 400 (URL バリデーション失敗)

---

### POST /api/connectors/:type/test

Webhook のテスト送信を行う。実際にテストメッセージを送信する。

**Request Body:** なし

**Response: 200 OK**

```json
{
  "success": true,
  "message": "Test message sent successfully"
}
```

**Errors:** 404 (コネクタ未登録), 400 (送信失敗)

---

## 4. Health / Audit Logs

### GET /api/health

ヘルスチェック。DB 接続確認を含む。

**Response: 200 OK**

```json
{
  "status": "ok",
  "timestamp": "2026-03-05T12:00:00.000Z",
  "db": "connected"
}
```

---

### GET /api/audit-logs

監査ログ一覧を取得する。

**Query Parameters:**

| パラメータ | 型 | 必須 | 説明 |
|-----------|-----|------|------|
| postId | string | No | 投稿 ID でフィルタ (resourceType=post + resourceId の短縮形) |
| resourceType | string | No | フィルタ: `post`, `connector` |
| resourceId | string | No | 特定リソースのログのみ |
| action | string | No | アクション名でフィルタ (例: `post.created`, `post.published`) |
| limit | number | No | 取得件数 (default: 50, max: 200) |
| offset | number | No | オフセット (default: 0) |

レスポンスは `createdAt` 降順 (新しい順) で返される。

**Response: 200 OK**

```json
{
  "items": [
    {
      "id": "...",
      "actor": "user",
      "action": "post.created",
      "resourceType": "post",
      "resourceId": "550e8400-...",
      "detail": { "title": "新機能リリースのお知らせ" },
      "createdAt": "2026-03-05T12:00:00.000Z"
    }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```

---

## 監査ログに記録するアクション一覧

| action | 発生タイミング |
|--------|---------------|
| post.created | 投稿作成 |
| post.updated | 投稿更新 |
| post.deleted | 投稿削除 |
| post.request_review | レビュー依頼 |
| post.approved | 承認 |
| post.rejected | 差し戻し |
| post.published | 公開成功 |
| post.publish_failed | 公開失敗 (status は approved 維持) |
| connector.updated | コネクタ設定更新 |
| connector.tested | コネクタテスト送信 |

---

## 認証追加時の拡張ポイント

MVP では認証なしだが、以下の設計で後付けを容易にしている:

1. **actor フィールド**: 全ての workflow_events, audit_logs に `actor` を持つ。MVP では `"user"` 固定。認証追加時に `user_id` に置き換える。
2. **Fastify preHandler**: 認証プラグインを `fastify.register()` で追加し、`preHandler` フックで JWT/session を検証。既存ルートは変更不要。
3. **Request 型拡張**: `fastify.decorateRequest('user', null)` で `request.user` を追加。サービス層は `actor` パラメータで受け取るため、呼び出し元の変更のみで対応可能。
