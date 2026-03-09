# SNS Post Creation

SNS投稿の作成・レビュー・公開を一元管理する自動化アプリ (MVP)。

## このアプリでできること

- **投稿の作成・編集** — タイトルと本文を入力し、Slack / Discord / X (Twitter) への投稿を下書きとして作成
- **承認ワークフロー** — Draft → レビュー依頼 → 承認 → 公開 の 4 ステップで投稿を管理
- **差し戻し** — レビュー中・承認済みの投稿を理由付きで Draft に戻す
- **Webhook 送信** — 承認済み投稿を Slack / Discord / X チャンネルに Webhook で自動送信
- **スケジュール公開** — 承認済み投稿を未来の日時に予約公開 (サーバ内ポーリング、60秒間隔)
- **JWT 認証** — email + password による登録・ログイン。トークンベースの API 認証
- **ロールベース認可** — author (作成) / reviewer (承認・公開) / admin (全権限) の 3 ロール
- **監査ログ** — すべての操作を記録し、誰がいつ何をしたかを追跡可能
- **リトライ** — 送信失敗時もステータスは approved のまま維持。URL 修正後に再送信可能

## MVP 対象プラットフォーム

| プラットフォーム | 連携方式 | 設定に必要なもの |
|---|---|---|
| Slack | Incoming Webhook | Slack App の Webhook URL |
| Discord | Webhook | Discord サーバーの Webhook URL |
| X (Twitter) | Webhook Proxy | Twitter Webhook Proxy の URL |

## 投稿ワークフロー

```
Draft → Review Requested → Approved → Published
            ↓ (差し戻し)       ↓ (差し戻し)   ↑
            └──── Draft ◄─────┘          Scheduled (予約公開)
                                             ↕ (キャンセル)
                                          Approved

公開失敗時: Approved (即時) / Scheduled (予約) のまま維持 → リトライ可能
```

詳細は [docs/workflow.md](docs/workflow.md) を参照。

## 技術スタック

| レイヤー | 技術 |
|----------|------|
| ランタイム | Node.js 20 LTS (TypeScript) |
| サーバ | Fastify 5 |
| DB | SQLite (better-sqlite3 + Drizzle ORM) |
| フロント | React 19 + Vite 6 (SPA) |
| バリデーション | Zod (server / client 共有) |
| ログ | pino (Fastify 内蔵) |
| 認証 | JWT (jsonwebtoken + bcryptjs) |
| テスト | Vitest + Supertest (108 tests) |
| 環境 | Windows ネイティブ (Docker 不使用) |

詳細な技術選定理由は [docs/tech_stack.md](docs/tech_stack.md) を参照。

## ドキュメント

- [技術スタック](docs/tech_stack.md)
- [MVP スコープ](docs/mvp_scope.md)
- [ワークフロー詳細](docs/workflow.md)
- [API 設計](docs/api.md)
- [DB スキーマ](docs/db_schema.md)
- [タスク一覧](docs/tasks.md)
- [デモチェックリスト](docs/demo_checklist.md) — 正常系・異常系の確認手順

---

## クイックスタート (5分でデモ準備完了)

### 前提条件

- Node.js 20 LTS 以上
- npm 10 以上
- Windows 10/11 (Mac/Linux でも動作可)

### 1. インストール

```powershell
npm install
```

### 2. 環境変数設定 (認証を有効にする場合)

```powershell
# .env.example をコピーして .env を作成
copy .env.example .env
# JWT_SECRET を任意の文字列に変更
```

> **Note:** `JWT_SECRET` を設定しない場合、認証なしモード (ログイン不要) で動作します。

### 3. DB 初期化 + デモデータ投入

```powershell
npm run db:migrate -w server
npm run seed
```

seed コマンドにより以下が作成されます:

**デモユーザー** (全員パスワード: `password123`):

| email | ロール | できること |
|-------|--------|-----------|
| admin@example.com | admin | 全操作 |
| reviewer@example.com | reviewer | 承認・差し戻し・公開・スケジュール |
| author@example.com | author | 投稿作成・編集・レビュー依頼 |

**デモ投稿:**

| 投稿 | ステータス | 対象 | デモ用途 |
|------|-----------|------|---------|
| New Feature Release v2.0 | Draft | Slack | フルフロー体験用 |
| Weekly Team Update #42 | Review Requested | Slack+Discord+Twitter | 承認/差し戻し体験用 |
| Maintenance Notice | Approved | Slack | 公開/スケジュール体験用 |
| Community Event | Draft | Discord | 編集/削除体験用 |

+ Slack / Discord / Twitter コネクタ設定 (プレースホルダ URL)

### 4. 開発サーバ起動

```powershell
npm run dev
```

ブラウザで **http://localhost:5173** を開く。

---

## デモ手順 (正常系)

### Step 1: ログイン

1. http://localhost:5173 を開く → ログイン画面が表示
2. admin@example.com / password123 でログイン
3. ヘッダーに「Admin User」と「ADMIN」バッジが表示

### Step 2: 投稿一覧の確認

1. 4 件の投稿がステータス別に表示される
2. フィルタ (All / Draft / Review / Approved / Scheduled / Published) で絞り込みを確認

### Step 3: フルワークフロー体験

1. 「New Feature Release v2.0」をクリック → **Draft** 状態を確認
2. **Request Review** ボタンをクリック → Review Requested に遷移
3. **Approve** ボタンをクリック → Approved に遷移
4. エンドポイント選択で「slack」を選び **Publish** をクリック

> **Note:** プレースホルダ URL のままだと送信失敗になります (想定動作)。
> 実際の Webhook URL を設定する場合は下記「コネクタ設定手順」を参照。

### Step 4: 差し戻しの体験

1. 「Weekly Team Update #42」(Review Requested) をクリック
2. **Reject** → 理由を入力 → **Confirm Reject**
3. Draft に戻り、History に差し戻し理由が表示される

### Step 5: コネクタ設定の確認

1. ヘッダーの「Connectors」をクリック
2. 登録済みの Slack / Discord / Twitter が一覧表示される
3. 「Edit」で URL を変更、「Test」でテスト送信

詳細な確認シナリオは [docs/demo_checklist.md](docs/demo_checklist.md) を参照。

---

## コネクタ設定手順

### Slack Webhook の取得

1. https://api.slack.com/apps にアクセス
2. アプリを作成 (または既存アプリを選択)
3. **Incoming Webhooks** を有効化
4. **Add New Webhook to Workspace** → チャンネルを選択
5. 生成された URL (`https://hooks.slack.com/services/T.../B.../xxx`) をコピー
6. アプリの Connectors ページで Slack に URL を登録

### Discord Webhook の取得

1. Discord サーバーの **サーバー設定 > 連携サービス > ウェブフック**
2. **新しいウェブフック** → チャンネルを選択 → 名前を設定
3. **ウェブフック URL をコピー** (`https://discord.com/api/webhooks/...`)
4. アプリの Connectors ページで Discord に URL を登録

### 送信テスト

1. Connectors ページで **Test** ボタンをクリック
2. 成功すれば該当チャンネルにテストメッセージが届く
3. 失敗した場合は URL が正しいか、Webhook が有効か確認

---

## 失敗系の確認ポイント

| ケース | 期待動作 | 確認方法 |
|--------|---------|---------|
| Webhook URL 未設定で Publish | 「No connectors configured」と表示 | Connectors を空にして approved 投稿を確認 |
| プレースホルダ URL で Publish | 送信失敗エラー表示、Status は Approved のまま | seed データの approved 投稿で Publish |
| Draft から直接 Approve (API) | 409 エラー | PowerShell で API 直接呼び出し |
| 差し戻し理由なしで Reject | ボタンが disabled | UI で reason 空欄を確認 |
| Webhook URL が HTTP | 400 バリデーションエラー | Connectors ページで http:// URL を入力 |

---

## API 動作確認 (PowerShell)

```powershell
# 投稿作成
Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/posts `
  -ContentType 'application/json' `
  -Body '{"title":"Test","content":"Hello","connectors":["slack"]}'

# 投稿一覧
Invoke-RestMethod http://localhost:3001/api/posts

# 投稿詳細 (workflowEvents 含む)
Invoke-RestMethod http://localhost:3001/api/posts/<id>

# ワークフロー操作
Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/posts/<id>/actions/request-review `
  -ContentType 'application/json' -Body '{}'

Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/posts/<id>/actions/approve `
  -ContentType 'application/json' -Body '{}'

Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/posts/<id>/actions/reject `
  -ContentType 'application/json' -Body '{"reason":"修正が必要です"}'

# コネクタ登録
Invoke-RestMethod -Method PUT -Uri http://localhost:3001/api/connectors/slack `
  -ContentType 'application/json' `
  -Body '{"webhookUrl":"https://hooks.slack.com/services/YOUR/WEBHOOK/URL","channelName":"#general"}'

# コネクタ一覧
Invoke-RestMethod http://localhost:3001/api/connectors

# 公開 (endpointId はコネクタ設定の id)
Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/posts/<id>/actions/publish `
  -ContentType 'application/json' -Body '{"endpointId":"<connector-id>"}'

# 監査ログ
Invoke-RestMethod http://localhost:3001/api/audit-logs

# ヘルスチェック
Invoke-RestMethod http://localhost:3001/api/health
```

---

## テスト

```powershell
npm test
# 108 tests passed (10 test files)
```

テスト内訳:
- Health (1) / Post CRUD (15) / Workflow (11) / Publish (10) / Connectors (13) / Audit Logs (5)
- Schedule (10) / Auth (10) / Authorization (20) / E2E Workflow (13)

## Lint / Format

```powershell
npm run lint
npm run format
```

## ビルド (本番用)

```powershell
npm run build
# client → Vite build, server → tsc
```

本番起動:
```powershell
$env:NODE_ENV="production"; node server/dist/server.js
# client/dist を Fastify static で配信 (port 3001)
```

---

## プロジェクト構成

```
sns-post-creation/
├── package.json           # ルート (npm workspaces)
├── tsconfig.base.json     # 共有 TS 設定
├── eslint.config.js       # ESLint 9 flat config
├── .prettierrc
├── shared/                # 共有 Zod スキーマ / 型定義
│   └── src/schemas.ts
├── server/                # Fastify バックエンド
│   ├── src/
│   │   ├── server.ts      # エントリポイント (listen)
│   │   ├── app.ts         # Fastify インスタンス生成
│   │   ├── seed.ts        # デモ用サンプルデータ投入
│   │   ├── db/            # Drizzle スキーマ + DB 接続
│   │   ├── routes/        # ルートハンドラ
│   │   ├── services/      # ビジネスロジック
│   │   ├── connectors/    # Slack / Discord / Twitter Webhook 送信
│   │   ├── lib/           # ユーティリティ (errors 等)
│   │   └── plugins/       # Fastify プラグイン
│   ├── tests/             # API テスト (108 tests)
│   ├── drizzle/           # マイグレーション (自動生成)
│   └── .data/             # SQLite DB ファイル (.gitignore)
├── client/                # React + Vite SPA
│   └── src/
│       ├── api.ts         # API クライアント (fetch wrapper + auth)
│       ├── App.tsx        # ルーティング設定
│       ├── Layout.tsx     # アプリシェル (ヘッダー + ナビ + ユーザー情報)
│       ├── styles.css     # グローバル CSS
│       ├── auth/          # 認証 (AuthContext, ProtectedRoute)
│       └── pages/         # ページコンポーネント (Login, Register 含む)
└── docs/                  # 設計ドキュメント
```

---

## DB リセット

```powershell
Remove-Item server/.data/app.db -ErrorAction SilentlyContinue
npm run db:migrate -w server
npm run seed
```

---

## 認証 & ロール

`JWT_SECRET` 環境変数を設定すると JWT 認証が有効化されます。

### ロール一覧

| ロール | 投稿作成 | 編集/削除 | レビュー依頼 | 承認/差し戻し | 公開/スケジュール |
|--------|---------|----------|------------|------------|----------------|
| author | ✅ | ✅ (自分の投稿) | ✅ (自分の投稿) | ❌ | ❌ |
| reviewer | ❌ | ❌ | ❌ | ✅ | ✅ |
| admin | ✅ | ✅ | ✅ | ✅ | ✅ |

### Auth API

```powershell
# ユーザー登録
Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/auth/register `
  -ContentType 'application/json' `
  -Body '{"email":"user@example.com","password":"password123","displayName":"User","role":"author"}'

# ログイン
Invoke-RestMethod -Method POST -Uri http://localhost:3001/api/auth/login `
  -ContentType 'application/json' `
  -Body '{"email":"user@example.com","password":"password123"}'

# 以降のリクエストは Authorization ヘッダーにトークンを付与
# -Headers @{Authorization="Bearer <token>"}
```

---

## 今後の拡張候補

| 機能 | 概要 |
|------|------|
| 追加コネクタ | LinkedIn / Instagram / Facebook |
| 画像・ファイル添付 | 投稿への画像 / 動画添付対応 |
| 通知機能 | レビュー依頼時のメール / Slack 通知 |
| 投稿テンプレート | よく使う投稿形式のテンプレート化 |
| 分析・レポート | 投稿数推移、承認リードタイムの可視化 |
| 複数ワークスペース | チーム / プロジェクト別の投稿管理 |

---

## ライセンス

Private
