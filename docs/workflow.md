# 投稿ワークフロー

## ステータス一覧

| ステータス | 説明 |
|-----------|------|
| Draft | 下書き。投稿者が自由に編集可能 |
| ReviewRequested | レビュー依頼済み。レビュアーの確認待ち |
| Approved | 承認済み。公開可能な状態 |
| Published | 公開済み。SNSに投稿完了 |

## 状態遷移図

```
                  レビュー依頼        承認           公開実行
  ┌───────┐     ┌─────────────┐    ┌──────────┐    ┌───────────┐
  │ Draft │────>│ Review      │───>│ Approved │───>│ Published │
  │       │     │ Requested   │    │          │    │           │
  └───────┘     └─────────────┘    └──────────┘    └───────────┘
      ^               │                  │
      │               │ 差し戻し          │ 差し戻し
      └───────────────┘──────────────────┘
```

## 遷移ルール

### Draft → ReviewRequested

- 投稿者がレビュー依頼を実行
- 本文が空でないことをバリデーション
- 対象コネクタが1つ以上選択されていること

### ReviewRequested → Approved

- レビュアーが承認を実行
- 承認コメント (任意) を付与可能

### ReviewRequested → Draft

- レビュアーが差し戻しを実行
- 差し戻し理由 (必須) を付与
- 投稿者が内容を修正して再度レビュー依頼可能

### Approved → Draft

- レビュアーが差し戻しを実行
- 差し戻し理由 (必須) を付与
- 公開前に承認を取り消すケースで使用

### Approved → Published

- 投稿者またはレビュアーが公開を実行
- 選択されたコネクタ (Slack / Discord) へ Webhook で投稿
- 全コネクタへの投稿成功で Published に遷移
- 一部失敗時はエラーを表示し、Approved 状態を維持

## 投稿データモデル (概要)

```
Post
├── id: string (UUID)
├── title: string
├── content: string (投稿本文)
├── status: Draft | ReviewRequested | Approved | Published | Failed
├── connectors: string[] (投稿先: "slack", "discord")
├── sourceType: "manual" | "slack" | "discord"
├── sourceRef: string | null
├── publishedAt: datetime | null
├── createdAt: datetime
└── updatedAt: datetime

WorkflowEvent
├── id: string (UUID)
├── postId: string (FK → Post)
├── action: "request_review" | "approve" | "reject" | "publish"
├── fromStatus: string
├── toStatus: string
├── actor: string
├── comment: string | null (reject の場合は理由)
└── createdAt: datetime
```

## API エンドポイント

| メソッド | パス | 説明 |
|---------|------|------|
| POST | /api/posts/:id/actions/request-review | Draft → ReviewRequested |
| POST | /api/posts/:id/actions/approve | ReviewRequested → Approved |
| POST | /api/posts/:id/actions/reject | ReviewRequested/Approved → Draft |
| POST | /api/posts/:id/actions/publish | Approved → Published (Webhook 送信) |

GET /api/posts/:id のレスポンスには `workflowEvents` 配列が含まれる (createdAt 昇順)。

## Publish (公開) の詳細

### リクエスト

`POST /api/posts/:id/actions/publish` に `{ endpointId: "<connector_config_id>" }` を送信する。
endpointId は `PUT /api/connectors/:type` で登録したコネクタ設定の ID。

### 送信フロー

1. 投稿の status が `approved` であることを確認
2. endpointId のコネクタ設定を取得
3. コネクタの type が投稿の connectors に含まれることを確認
4. Webhook を送信
5. 成功: status を `published` に遷移、publishedAt を設定
6. 失敗: status は `approved` のまま、publish_results に失敗記録を保存

### 送信失敗時の方針

**status は approved のまま維持し、リトライ可能にする。**

理由:
- ユーザーはステータスリセットなしで再度 publish を呼び出せる
- publish_results テーブルに失敗記録が残るため監査可能
- 将来の自動リトライ機能の追加が容易

## エラーハンドリング

- Webhook 送信失敗時: ステータスは approved を維持し、deliveryResult で失敗を通知
- 再度 publish を呼び出してリトライ可能
