# タスク一覧

MVP 実装に必要なタスクを分類・整理する。
実装順は「縦切り」: 基盤 → CRUD → ワークフロー → コネクタ → UI の順で、各段階で動くものを確認できる構成。

---

## Phase 0: 設計 (完了)

- [x] README.md 作成
- [x] MVP スコープ定義 (docs/mvp_scope.md)
- [x] ワークフロー設計 (docs/workflow.md)
- [x] タスク一覧作成 (docs/tasks.md)
- [x] 技術スタック最終決定 (docs/tech_stack.md)
- [x] API エンドポイント設計 (docs/api.md)
- [x] DB スキーマ設計 (docs/db_schema.md)

---

## Phase 1: プロジェクト基盤 (完了)

- [x] npm workspaces (root / server / client / shared)
- [x] TypeScript 設定 (tsconfig.base.json + workspace 別)
- [x] ESLint 9 flat config + Prettier
- [x] .env.example
- [x] npm scripts (dev, dev:server, dev:client, build, test, lint, format)
- [x] better-sqlite3 + Drizzle ORM + drizzle-kit
- [x] Drizzle スキーマ定義 (server/src/db/schema.ts)
- [x] DB 接続モジュール (server/src/db/index.ts)
- [x] Fastify インスタンス + エントリポイント (app.ts / server.ts)
- [x] pino ロガー (dev: pino-pretty)
- [x] GET /api/health
- [x] actor プラグイン (preHandler で request.actor 注入)
- [x] Production 静的配信 (@fastify/static + SPA fallback)
- [x] Vite + React SPA 骨格 (client/)
- [x] Vite proxy (/api → :3001)
- [x] Vitest + Supertest テスト基盤
- [x] GET /api/health テスト

---

## Phase 2: Post CRUD API (完了)

- [x] 共有 Zod スキーマ (shared/src/schemas.ts)
  - [x] PostStatus / ConnectorType / SourceType enum
  - [x] CreatePostInput / UpdatePostInput
  - [x] PostResponse / PostListItem / PostListResponse
- [x] PostService (server/src/services/post.service.ts)
  - [x] create / findAll / findById / update / remove
  - [x] status 制約 (approved/published は更新不可、draft のみ削除可)
  - [x] audit_logs 記録 (post.created / post.updated / post.deleted)
- [x] Post CRUD ルート (server/src/routes/posts.ts)
  - [x] POST /api/posts
  - [x] GET /api/posts (status フィルタ + ページネーション)
  - [x] GET /api/posts/:id
  - [x] PATCH /api/posts/:id
  - [x] DELETE /api/posts/:id
- [x] 共通エラーハンドラ (AppError / ZodError 統一処理)
- [x] DB スキーマ更新 (body→content, sourceType, sourceRef, failed status)
- [x] テスト (16 tests passed)
  - [x] POST で draft 作成
  - [x] GET 一覧取得 + status フィルタ + ページネーション
  - [x] GET 単体取得 + 404
  - [x] PATCH draft 更新 + approved 拒否 (409) + 404
  - [x] DELETE draft 削除 + approved/published 拒否 (409) + 404

### Phase 2 残タスク
- [x] GET /api/audit-logs (監査ログ閲覧 API) → Phase 4 で実装
- [x] GET /api/posts/:id に workflowEvents を含める → Phase 3 で実装

---

## Phase 3: ワークフロー API (完了)

Phase 3 完了時点で、Draft → ReviewRequested → Approved の状態遷移と差し戻し (Approved → Draft 含む) が API で動作する。
(publish は Phase 4 でコネクタと結合)

### 3-1. ワークフローサービス
- [x] WorkflowService: requestReview / approve / reject (server/src/services/workflow.service.ts)
- [x] 状態遷移バリデーション (TRANSITIONS マップで from:action → to を管理)
- [x] workflow_events 記録 + audit_logs 記録
- [x] findByIdWithEvents: 投稿 + workflowEvents 結合取得

### 3-2. ルートハンドラ
- [x] POST /api/posts/:id/actions/request-review
- [x] POST /api/posts/:id/actions/approve
- [x] POST /api/posts/:id/actions/reject (reason 必須)

### 3-3. 投稿詳細の拡張
- [x] GET /api/posts/:id に workflowEvents 配列を含める (createdAt 昇順)

### 3-4. 共有スキーマ
- [x] WorkflowAction / WorkflowCommentInput / RejectInput
- [x] WorkflowEventResponse / PostDetailResponse / WorkflowActionResponse

### 3-5. テスト (11 tests passed)
- [x] draft → request-review (正常)
- [x] review_requested → approve (正常)
- [x] review_requested → reject (正常)
- [x] approved → reject (正常)
- [x] GET /api/posts/:id with workflowEvents (昇順確認)
- [x] GET /api/posts/:id 新規 draft (空配列)
- [x] draft → approve (409)
- [x] draft → reject (409)
- [x] approved → request-review (409)
- [x] non-existent post (404)
- [x] reject without reason (400)

---

## Phase 4: コネクタ実装 + Publish (完了)

Phase 4 完了時点で、Approved な投稿を Slack / Discord に実際に Webhook 送信できる。

### 4-1. コネクタ基盤
- [x] Connector インターフェース定義 (server/src/connectors/types.ts)
- [x] SlackConnector: Webhook 送信 (server/src/connectors/slack.ts)
- [x] DiscordConnector: Webhook 送信 (server/src/connectors/discord.ts)
- [x] ConnectorRegistry: type → Connector マッピング (server/src/connectors/registry.ts)
- [x] FetchFn 注入による testability (buildApp の fetchFn オプション)

### 4-2. コネクタ設定 API
- [x] ConnectorService: findAll / findByType / upsert / test (server/src/services/connector.service.ts)
- [x] GET /api/connectors
- [x] GET /api/connectors/:type
- [x] PUT /api/connectors/:type (Upsert)
- [x] POST /api/connectors/:type/test (実 Webhook テスト送信)

### 4-3. Publish アクション
- [x] WorkflowService.publish: コネクタ送信 + publish_results 記録
- [x] POST /api/posts/:id/actions/publish (endpointId 指定)
- [x] 送信失敗時: status は approved 維持、リトライ可能
- [x] provider 不一致チェック (post.connectors に含まれない type は 409)

### 4-4. 監査ログ閲覧 API
- [x] AuditLogService: findAll (postId / action / resourceType フィルタ)
- [x] GET /api/audit-logs (createdAt 降順)

### 4-5. 共有スキーマ追加
- [x] ConnectorConfigInput / ConnectorConfigResponse / ConnectorTestResponse
- [x] PublishInput / DeliveryResultResponse / PublishActionResponse
- [x] AuditLogResponse / AuditLogListResponse

### 4-6. テスト (24 tests passed)
Publish テスト (10):
- [x] approved → publish 成功 (status published, publishedAt 設定)
- [x] publish 時に workflow_events 記録
- [x] publish 時に audit_logs 記録
- [x] draft → publish (409)
- [x] review_requested → publish (409)
- [x] published → 再 publish (409)
- [x] endpoint 不存在 (404)
- [x] provider 不一致 (409)
- [x] connector 送信失敗 → status approved 維持
- [x] post 不存在 (404)

コネクタ設定テスト (9):
- [x] PUT で新規作成 / 更新
- [x] non-HTTPS URL 拒否 (400)
- [x] GET 一覧 / GET :type / 404
- [x] テスト送信成功 / 失敗 (400) / 未登録 (404)

監査ログテスト (5):
- [x] 一覧取得 / postId フィルタ / action フィルタ / ページネーション / 降順確認

---

## Phase 5: フロントエンド (React SPA) (完了)

Phase 5 完了時点で、ブラウザから全操作が行える。

### 5-1. Vite + React セットアップ
- [x] Vite 設定 (vite.config.ts, API プロキシ) ← Phase 1 で完了
- [x] React エントリポイント (client/src/) ← Phase 1 で完了
- [x] ルーティング (React Router DOM v7)
- [x] API クライアントユーティリティ (client/src/api.ts: fetch wrapper + ApiError)

### 5-2. ページ実装
- [x] レイアウトシェル (client/src/Layout.tsx: ヘッダー + ナビ)
- [x] グローバル CSS (client/src/styles.css: バッジ、カード、ボタン、フォーム、テーブル、タイムライン)
- [x] 投稿一覧ダッシュボード (client/src/pages/PostListPage.tsx: ステータスフィルタ、テーブル、空状態)
- [x] 投稿作成フォーム (client/src/pages/PostCreatePage.tsx: タイトル、本文、コネクタ選択)
- [x] 投稿詳細 / 編集画面 (client/src/pages/PostDetailPage.tsx: インライン編集、メタ情報表示)
- [x] ワークフロー操作 UI (レビュー依頼 / 承認 / 差し戻し / 公開ボタン、ステータス別表示切替)
- [x] コネクタ設定画面 (client/src/pages/ConnectorsPage.tsx: Webhook URL 登録 + テスト送信)

### 5-3. Fastify 静的ファイル配信
- [x] @fastify/static で client/dist を配信 ← Phase 1 で完了
- [x] SPA フォールバック ← Phase 1 で完了

### 5-4. ビルド検証
- [x] `npm run build -w client` 成功 (47 modules, 247KB JS + 4.6KB CSS)

---

## Phase 6: 結合テスト / 仕上げ (完了)

### 6-1. E2E ワークフローテスト
- [x] E2E 結合テスト追加 (server/tests/e2e-workflow.test.ts: 13 tests)
  - [x] フルフロー: Create → Request Review → Approve → Publish → Verify history
  - [x] 差し戻し + リトライ: Review → Reject → Re-submit → Approve → Fail → Retry → Published
  - [x] 再 publish 拒否 (published → publish は 409)
  - [x] audit_logs にすべてのアクションが記録されることを検証

### 6-2. デモ用データ / 導線整備
- [x] seed スクリプト (server/src/seed.ts) — 冪等、4 投稿 + 2 コネクタ
- [x] npm run seed コマンド追加

### 6-3. 手動確認ガイド
- [x] docs/demo_checklist.md — 正常系 7 シナリオ + 異常系 6 シナリオ
- [x] Slack / Discord Webhook 取得手順を README に追記
- [x] エラーケース確認ポイント表を README に追記

### 6-4. UI 改善
- [x] ステータスラベルの改善 (review_requested → "Review Requested" 等)
- [x] ワークフロー履歴のイベント名を日本語/英語ラベルに変換
- [x] Published 投稿に公開日時を表示
- [x] コネクタページに Webhook 取得手順ヒント + Edit ボタン追加
- [x] テスト送信中の loading 状態表示

### 6-5. README / ドキュメント最終整備
- [x] README を「開発者向け + デモ手順書」に再構成
- [x] クイックスタート (5分でデモ準備完了) セクション追加
- [x] 今後の拡張候補テーブル追加
- [x] docs/demo_checklist.md 新規作成

### 6-6. テスト結果
- [x] 全 64 tests passed (7 test files)
- [x] client build 成功 (249KB JS + 4.6KB CSS)

---

## 実装順の方針 (縦切り)

```
Phase 1 ✅ ────────────────────────────────────────────────
  npm workspaces → TS → Drizzle → Fastify → /health → テスト基盤

Phase 2 ✅ ────────────────────────────────────────────────
  shared Zod schemas → PostService → CRUD routes → tests

Phase 3 ✅ ────────────────────────────────────────────────
  WorkflowService (request-review / approve / reject) → tests

Phase 4 ✅ ────────────────────────────────────────────────
  ConnectorService (Slack / Discord) → publish → audit-logs → tests

Phase 5 ✅ ────────────────────────────────────────────────
  React SPA (一覧 → 作成 → 詳細 → ワークフロー操作 → 設定)

Phase 6 ✅ ────────────────────────────────────────────────
  結合テスト → seed → demo_checklist → UI改善 → README最終整備
```

---

## MVP 完了 🎉

全 6 Phase が完了。64 tests passed, client build 成功。
README のクイックスタートに従って 5 分でデモ環境を構築可能。
