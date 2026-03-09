# DB スキーマ設計 (SQLite)

## テーブル一覧

| テーブル | 用途 |
|---------|------|
| posts | 投稿本体 |
| workflow_events | ワークフロー状態遷移ログ |
| connector_configs | Slack/Discord Webhook 設定 |
| publish_results | 公開実行の結果 (成功/失敗) |
| audit_logs | 全操作の監査ログ |

### Assumption

- **post_versions は MVP で作らない**: 投稿の改訂履歴は workflow_events + PATCH の audit_logs で十分追跡可能。将来必要になったら追加する。
- **UUID**: SQLite に UUID 型はないため TEXT で保持。アプリ側で `crypto.randomUUID()` を使用。
- **日時**: SQLite に DATETIME 型はないため TEXT (ISO 8601 形式) で保持。
- **JSON 配列**: connectors カラムは TEXT に JSON 文字列を格納。SQLite の json 関数でクエリ可能。
- **enum 相当**: CHECK 制約で表現。Drizzle 側でも TypeScript union 型でマッピング。

---

## 1. posts

投稿の本体データ。

| カラム | 型 | NOT NULL | DEFAULT | 説明 |
|--------|-----|----------|---------|------|
| id | TEXT | Yes | -- | PK, UUID |
| title | TEXT | Yes | -- | タイトル (1-200文字) |
| body | TEXT | Yes | `''` | 本文 (1-4000文字) |
| status | TEXT | Yes | `'draft'` | draft / review_requested / approved / published |
| connectors | TEXT | Yes | `'[]'` | JSON 配列: `["slack"]`, `["discord"]`, `["slack","discord"]` |
| published_at | TEXT | No | NULL | 公開日時 (ISO 8601) |
| created_at | TEXT | Yes | `datetime('now')` | 作成日時 |
| updated_at | TEXT | Yes | `datetime('now')` | 更新日時 |

**制約:**
- PRIMARY KEY (id)
- CHECK (status IN ('draft', 'review_requested', 'approved', 'published'))

**インデックス:**
- `idx_posts_status` ON posts(status) -- ステータス別フィルタ用
- `idx_posts_created_at` ON posts(created_at) -- 一覧のソート用

---

## 2. workflow_events

ワークフローの状態遷移履歴。差し戻し理由もここに記録。

| カラム | 型 | NOT NULL | DEFAULT | 説明 |
|--------|-----|----------|---------|------|
| id | TEXT | Yes | -- | PK, UUID |
| post_id | TEXT | Yes | -- | FK → posts(id) |
| action | TEXT | Yes | -- | request_review / approve / reject / publish |
| from_status | TEXT | Yes | -- | 遷移元ステータス |
| to_status | TEXT | Yes | -- | 遷移先ステータス |
| actor | TEXT | Yes | `'user'` | 操作者 (MVP では固定、将来 user_id) |
| comment | TEXT | No | NULL | コメント / 差し戻し理由 |
| created_at | TEXT | Yes | `datetime('now')` | 発生日時 |

**制約:**
- PRIMARY KEY (id)
- FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
- CHECK (action IN ('request_review', 'approve', 'reject', 'publish'))

**インデックス:**
- `idx_workflow_events_post_id` ON workflow_events(post_id) -- 投稿別イベント取得用
- `idx_workflow_events_created_at` ON workflow_events(created_at)

---

## 3. connector_configs

Slack / Discord の Webhook 設定。

| カラム | 型 | NOT NULL | DEFAULT | 説明 |
|--------|-----|----------|---------|------|
| id | TEXT | Yes | -- | PK, UUID |
| type | TEXT | Yes | -- | `slack` / `discord` |
| webhook_url | TEXT | Yes | -- | Webhook URL |
| channel_name | TEXT | No | NULL | チャンネル表示名 (メモ用) |
| enabled | INTEGER | Yes | `1` | 有効/無効 (0 or 1) |
| created_at | TEXT | Yes | `datetime('now')` | 作成日時 |
| updated_at | TEXT | Yes | `datetime('now')` | 更新日時 |

**制約:**
- PRIMARY KEY (id)
- UNIQUE (type) -- コネクタ種別ごとに1件のみ
- CHECK (type IN ('slack', 'discord'))

---

## 4. publish_results

公開実行時のコネクタ別送信結果。

| カラム | 型 | NOT NULL | DEFAULT | 説明 |
|--------|-----|----------|---------|------|
| id | TEXT | Yes | -- | PK, UUID |
| post_id | TEXT | Yes | -- | FK → posts(id) |
| connector_type | TEXT | Yes | -- | `slack` / `discord` |
| success | INTEGER | Yes | -- | 1: 成功 / 0: 失敗 |
| response_body | TEXT | No | NULL | Webhook レスポンスボディ |
| error_message | TEXT | No | NULL | エラーメッセージ |
| created_at | TEXT | Yes | `datetime('now')` | 送信日時 |

**制約:**
- PRIMARY KEY (id)
- FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
- CHECK (connector_type IN ('slack', 'discord'))

**インデックス:**
- `idx_publish_results_post_id` ON publish_results(post_id)

---

## 5. audit_logs

全操作の監査ログ。認証がない MVP でも actor を記録し、将来の拡張に備える。

| カラム | 型 | NOT NULL | DEFAULT | 説明 |
|--------|-----|----------|---------|------|
| id | TEXT | Yes | -- | PK, UUID |
| actor | TEXT | Yes | `'user'` | 操作者 (MVP では固定) |
| action | TEXT | Yes | -- | 操作種別 (例: `post.created`) |
| resource_type | TEXT | Yes | -- | リソース種別: `post` / `connector` |
| resource_id | TEXT | No | NULL | 対象リソースの ID |
| detail | TEXT | No | NULL | JSON: 操作の詳細情報 |
| created_at | TEXT | Yes | `datetime('now')` | 発生日時 |

**制約:**
- PRIMARY KEY (id)

**インデックス:**
- `idx_audit_logs_resource` ON audit_logs(resource_type, resource_id) -- リソース別フィルタ用
- `idx_audit_logs_created_at` ON audit_logs(created_at) -- 時系列ソート用
- `idx_audit_logs_action` ON audit_logs(action) -- アクション別フィルタ用

---

## ER 図 (テキスト)

```
┌──────────────────┐       ┌──────────────────────┐
│      posts       │       │   workflow_events     │
├──────────────────┤       ├──────────────────────┤
│ id          (PK) │──┐    │ id             (PK)  │
│ title            │  │    │ post_id        (FK)  │──┐
│ body             │  │    │ action               │  │
│ status           │  │    │ from_status          │  │
│ connectors (JSON)│  │    │ to_status            │  │
│ published_at     │  ├───<│ actor                │  │
│ created_at       │  │    │ comment              │  │
│ updated_at       │  │    │ created_at           │  │
└──────────────────┘  │    └──────────────────────┘  │
                      │                              │
                      │    ┌──────────────────────┐  │
                      │    │   publish_results    │  │
                      │    ├──────────────────────┤  │
                      │    │ id             (PK)  │  │
                      ├───<│ post_id        (FK)  │──┘
                      │    │ connector_type       │
                      │    │ success              │
                      │    │ response_body        │
                      │    │ error_message        │
                      │    │ created_at           │
                      │    └──────────────────────┘
                      │
┌──────────────────┐  │    ┌──────────────────────┐
│ connector_configs│  │    │    audit_logs         │
├──────────────────┤  │    ├──────────────────────┤
│ id          (PK) │  │    │ id             (PK)  │
│ type      (UQ)   │  │    │ actor                │
│ webhook_url      │  │    │ action               │
│ channel_name     │  │    │ resource_type        │
│ enabled          │  │    │ resource_id          │
│ created_at       │  │    │ detail (JSON)        │
│ updated_at       │  │    │ created_at           │
└──────────────────┘  │    └──────────────────────┘
```

---

## 将来拡張メモ

| 拡張内容 | スキーマ変更 |
|----------|-------------|
| post_versions (改訂履歴) | 新テーブル追加。post_id FK + version 番号 + body スナップショット |
| 認証/ユーザー | users テーブル追加。actor カラムを user_id (FK) に変更 |
| スケジューラ | posts に `scheduled_at TEXT` カラム追加 |
| 追加コネクタ | connector_configs.type の CHECK 制約を ALTER。publish_results.connector_type も同様 |
| マルチテナント | 全テーブルに `team_id TEXT NOT NULL` + FK 追加 |
