# 技術スタック (確定)

## Decision Summary

| レイヤー | 採用技術 | バージョン目安 |
|----------|---------|---------------|
| ランタイム | Node.js 20 LTS | ^20.x |
| 言語 | TypeScript 5 | ^5.x |
| サーバ | Fastify 5 | ^5.x |
| DB ドライバ | better-sqlite3 | ^11.x |
| ORM | Drizzle ORM | ^0.38.x |
| マイグレーション | drizzle-kit | ^0.30.x |
| バリデーション | Zod | ^3.x |
| ログ | pino (Fastify 内蔵) | -- |
| フロント | React 19 + Vite 6 | ^19.x / ^6.x |
| UI ライブラリ | なし (素の CSS Modules) | -- |
| テスト | Vitest + Supertest | ^3.x / ^7.x |
| Linter | ESLint 9 (flat config) | ^9.x |
| Formatter | Prettier | ^3.x |
| パッケージマネージャ | npm | -- |

## 各決定の理由

### TypeScript

- ワークフロー状態遷移の型安全性が最重要。status の union 型でコンパイル時にミスを防ぐ。
- Zod スキーマから型を自動導出し、API リクエスト/レスポンスの型を一元管理。
- フロントエンド (React) とバックエンドで型定義を共有できる。

### Fastify (vs Express)

- TypeScript ファーストで型推論が充実。
- JSON Schema バリデーションが組み込み (Zod と連携)。
- pino ロガーが内蔵。Express のように別途 morgan 等を入れる必要なし。
- プラグインアーキテクチャにより、将来の認証追加が `fastify.register()` 一発。
- Express より高速だが、MVP ではパフォーマンスは副次的な理由。

### better-sqlite3 + Drizzle ORM (vs Prisma / raw SQL)

- **better-sqlite3**: 同期 API で SQLite に最適。node-sqlite3 は非同期だが SQLite 自体がシングルスレッドなので不要な複雑さ。Windows ネイティブビルド対応。
- **Drizzle ORM**: 軽量 (Prisma の 1/10 以下のバンドルサイズ)。SQL ライクな API で学習コスト低。スキーマ定義から型を自動生成。drizzle-kit でマイグレーション管理。
- **Prisma 不採用理由**: バイナリエンジン依存、Windows でのビルドトラブルが多い、MVP には重量級。
- **Raw SQL 不採用理由**: 型安全性がない、マイグレーション管理を自前で作る必要あり。

### React + Vite SPA (vs EJS / Next.js)

- **EJS 不採用理由**: ワークフロー操作 (承認/差し戻し) でページ遷移なしの UX が必要。SPA のインタラクティブ性が MVP でも価値あり。
- **Next.js 不採用理由**: SSR/SSG は MVP に不要。Fastify との二重サーバ構成になり Windows 環境で複雑化。
- **Vite + React**: HMR が高速、設定が最小限、Fastify が `dist/client` を静的配信する単一プロセス構成。
- **CSS Modules**: UI ライブラリは導入しない。MVP は機能優先でスタイリングは最小限。素の CSS Modules でスコープ付きスタイル。

### Zod

- Fastify のリクエストバリデーションに使用。
- Drizzle スキーマから Zod スキーマを生成可能 (drizzle-zod)。
- フロントエンドのフォームバリデーションでも同じスキーマを再利用。

### Vitest + Supertest

- Vitest: Vite ベースで TypeScript ネイティブ、設定不要に近い。Jest 互換 API。
- Supertest: Fastify インスタンスに直結して HTTP テスト。実サーバ起動不要。
- MVP では unit (サービス層) + integration (API エンドポイント) の 2 層のみ。E2E は Phase 5。

### pino (ログ)

- Fastify 内蔵。追加パッケージ不要。
- JSON 構造化ログ。開発時は pino-pretty で整形。
- audit_logs テーブルへのログ書き込みはアプリケーション層で明示的に行う (pino のトランスポートは使わない)。

## MVP での妥協点

1. **認証なし**: 全 API は認証不要。actor は `"user"` 固定。テーブルには `actor` カラムを持たせ、後から認証を足せる設計。
2. **CSS Modules のみ**: デザインシステムや UI コンポーネントライブラリは入れない。見た目は最低限。
3. **E2E テストなし**: Phase 5 で Playwright 等を検討。MVP は Vitest + Supertest で API テストのみ。
4. **シングルプロセス**: Fastify が API サーバ + 静的ファイル配信を兼ねる。将来 BFF 分離が必要になったら分ける。
5. **post_versions テーブルなし**: 投稿の改訂履歴は MVP では持たない。workflow_events で状態遷移のみ記録。

## 将来拡張への備え

| 将来機能 | 現設計での準備 |
|----------|---------------|
| 認証 (JWT / session) | Fastify プラグインで `preHandler` フックを追加。actor カラム既設。 |
| ロール (投稿者/レビュアー) | audit_logs.actor, workflow_events.actor を user_id に差し替え。 |
| スケジューラ | posts テーブルに `scheduled_at` カラム追加 + node-cron or BullMQ。 |
| 追加コネクタ (X, Instagram) | connector_configs.type の CHECK 制約を拡張 + コネクタクラス追加。 |
| 画像添付 | posts に attachments JSON カラム or 別テーブル追加。 |
| マルチテナント | 全テーブルに `team_id` カラム追加。 |

## プロジェクト構成 (予定)

```
snsPostCreation/
├── src/
│   ├── server/              # Fastify バックエンド
│   │   ├── index.ts         # エントリポイント
│   │   ├── app.ts           # Fastify インスタンス生成
│   │   ├── routes/          # ルートハンドラ
│   │   ├── services/        # ビジネスロジック
│   │   ├── connectors/      # Slack / Discord 送信
│   │   └── db/              # Drizzle スキーマ / マイグレーション
│   │       ├── schema.ts    # Drizzle テーブル定義
│   │       ├── index.ts     # DB 接続
│   │       └── migrations/  # drizzle-kit 生成
│   ├── client/              # React フロントエンド
│   │   ├── index.html
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── pages/
│   │   └── components/
│   └── shared/              # 共有型定義 / Zod スキーマ
│       ├── types.ts
│       └── schemas.ts
├── tests/
│   ├── unit/
│   └── integration/
├── docs/
├── drizzle.config.ts
├── vite.config.ts
├── tsconfig.json
├── tsconfig.server.json
├── package.json
└── .env.example
```
