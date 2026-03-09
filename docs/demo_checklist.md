# デモチェックリスト

上司向けデモや動作確認で使用するチェックリスト。
seed データを投入済みの状態を前提とする。

---

## 事前準備 (5分)

```powershell
npm install
npm run db:migrate -w server
npm run seed
npm run dev
# ブラウザで http://localhost:5173 を開く
```

---

## A. 正常系シナリオ

### A-0. ログイン & ロール確認

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | http://localhost:5173 を開く | ログイン画面が表示される |
| 2 | admin@example.com / password123 でログイン | 一覧画面に遷移、ヘッダーに「Admin User」+「ADMIN」バッジ |
| 3 | ログアウト → author@example.com でログイン | 「AUTHOR」バッジ表示 |
| 4 | 投稿詳細 → Approve/Publish/Schedule ボタンが非表示 | author にはレビュー/公開権限なし |
| 5 | ログアウト → reviewer@example.com でログイン | 「REVIEWER」バッジ表示 |
| 6 | 投稿作成 (New Post) → 403 エラー | reviewer は投稿作成不可 |
| 7 | ログアウト → admin でログインし直す | 以降のデモは admin で実施 |

### A-1. 投稿の新規作成

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | 一覧画面で「New Post」クリック | 作成フォームが表示される |
| 2 | Title: `Monthly Report`, Content: 任意, Connectors: Slack にチェック | - |
| 3 | 「Create Draft」クリック | 詳細画面に遷移, Status = draft |
| 4 | 一覧に戻る → All フィルタで確認 | 新しい投稿が表示されている |

### A-2. フルワークフロー (作成済み draft → 公開)

seed データの「New Feature Release v2.0」(draft) を使用:

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | 一覧で「New Feature Release v2.0」をクリック | 詳細画面, Status = draft |
| 2 | 「Request Review」クリック | Status → review requested, History に記録 |
| 3 | 「Approve」クリック | Status → approved, History に記録 |
| 4 | エンドポイント選択で Slack を選び「Publish」クリック | (下記参照) |

**Publish 結果の確認:**
- **Webhook URL が本物の場合**: Status → published, 成功メッセージ, Slack にメッセージ到着
- **Webhook URL がプレースホルダの場合**: 送信失敗エラー表示, Status は approved のまま

### A-3. 承認済み投稿の公開 (seed データ利用)

seed データの「Maintenance Notice: Server Migration」(approved) を使用:

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | 一覧で「Maintenance Notice...」をクリック | 詳細画面, Status = approved |
| 2 | History に request_review → approve の 2件が表示 | 時系列で表示 |
| 3 | Slack エンドポイントを選び「Publish」クリック | (Webhook URL 次第で成功/失敗) |

### A-4. レビュー中投稿の承認/差し戻し

seed データの「Weekly Team Update #42」(review_requested) を使用:

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | 一覧で「Weekly Team Update #42」をクリック | 詳細画面, Status = review requested |
| 2 | 「Approve」クリック | Status → approved |
| **または** | | |
| 2' | 「Reject」クリック → reason 入力 → 「Confirm Reject」 | Status → draft, History に reject 理由表示 |

### A-5. 投稿の編集・削除

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | draft 投稿の詳細で「Edit」クリック | 編集フォームが表示 |
| 2 | タイトルや本文を変更して「Save」 | 更新が反映 |
| 3 | draft 投稿の詳細で「Delete」クリック | 確認ダイアログ → 一覧に戻る |

### A-6. コネクタ設定

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | ヘッダーの「Connectors」クリック | コネクタ一覧が表示 (seed で Slack + Discord + Twitter) |
| 2 | Webhook URL を実 URL に更新して「Save」 | 成功メッセージ |
| 3 | 「Test」ボタンクリック | テスト送信の成功/失敗メッセージ |

### A-7. ステータスフィルタ

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | 一覧画面で「Draft」フィルタクリック | draft 投稿のみ表示 |
| 2 | 「Review」フィルタクリック | review_requested 投稿のみ |
| 3 | 「Scheduled」フィルタクリック | scheduled 投稿のみ |
| 4 | 「All」で全件表示に戻る | 件数カウントが正しい |

### A-8. スケジュール公開

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | approved 投稿の詳細で「Schedule」ボタンクリック | 日時入力フォームが表示される |
| 2 | 未来の日時を選択して「Confirm Schedule」 | Status → scheduled, 予約日時が表示される |
| 3 | 一覧で Scheduled フィルタをクリック | 予約中の投稿が表示される |
| 4 | 詳細で「Cancel Schedule」クリック | Status → approved に戻る |

---

## B. 異常系 / エッジケースシナリオ

### B-1. 差し戻し (Reject with reason)

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | review_requested な投稿の詳細を開く | Approve / Reject ボタンが表示 |
| 2 | 「Reject」クリック | reason 入力エリアが表示 |
| 3 | reason を空のまま「Confirm Reject」 | ボタンが disabled (入力必須) |
| 4 | reason を入力して「Confirm Reject」 | Status → draft, History に理由が表示 |

### B-2. Webhook 未設定で Publish

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | Connectors ページですべてのコネクタを削除 (または DB リセット) | コネクタ 0件 |
| 2 | approved 投稿の詳細を開く | 「No connectors configured. Set up connectors」リンクが表示 |
| 3 | Publish ボタンは表示されない | コネクタ未設定の案内のみ |

### B-3. Provider 不一致

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | Discord のみ対象の投稿を作成して approved まで進める | - |
| 2 | 公開画面のエンドポイント選択 | Discord エンドポイントのみ表示 (Slack は表示されない) |

**API レベルの確認 (curl):**
```powershell
# Discord 投稿に Slack endpoint で publish → 409
Invoke-RestMethod -Method POST `
  -Uri http://localhost:3001/api/posts/<id>/actions/publish `
  -ContentType 'application/json' `
  -Body '{"endpointId":"<slack-endpoint-id>"}'
# → 409: Post does not target 'slack' connector
```

### B-4. 送信失敗 → リトライ

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | プレースホルダ Webhook URL のまま approved 投稿を Publish | エラー表示「Publish failed: ... Post remains approved — you can retry.」 |
| 2 | Status は approved のまま | 一覧でもステータス変化なし |
| 3 | Connectors ページで正しい URL に更新 | - |
| 4 | 再度 Publish | 成功すれば published に遷移 |

### B-5. 不正な状態遷移

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | draft 投稿に対して直接 approve (API) | 409: Cannot 'approve' post in 'draft' status |
| 2 | published 投稿に対して再 publish (API) | 409: Cannot publish post in 'published' status |

**API で確認:**
```powershell
# draft → approve (409)
Invoke-RestMethod -Method POST `
  -Uri http://localhost:3001/api/posts/<draft-id>/actions/approve `
  -ContentType 'application/json' -Body '{}'

# published → publish (409)
Invoke-RestMethod -Method POST `
  -Uri http://localhost:3001/api/posts/<published-id>/actions/publish `
  -ContentType 'application/json' -Body '{"endpointId":"<any>"}'
```

### B-6. バリデーションエラー

| # | 操作 | 期待結果 |
|---|------|----------|
| 1 | 投稿作成でタイトル空のまま Submit | ブラウザの required バリデーション |
| 2 | コネクタ登録で HTTP URL を入力 | 400: Webhook URL must use HTTPS |
| 3 | コネクタ未選択で投稿作成 | 「Select at least one connector」エラー |

---

## C. 監査ログの確認

操作後に以下で監査ログを確認できる:

```powershell
# 全ログ
Invoke-RestMethod http://localhost:3001/api/audit-logs

# 特定投稿のログ
Invoke-RestMethod "http://localhost:3001/api/audit-logs?postId=<post-id>"

# アクション別
Invoke-RestMethod "http://localhost:3001/api/audit-logs?action=post.published"
Invoke-RestMethod "http://localhost:3001/api/audit-logs?action=post.publish_failed"
```

確認ポイント:
- `post.created` — 投稿作成時
- `post.request_review` — レビュー依頼時
- `post.approved` — 承認時
- `post.rejected` — 差し戻し時
- `post.scheduled` — スケジュール設定時
- `post.schedule_cancelled` — スケジュールキャンセル時
- `post.published` — 公開成功時
- `post.publish_failed` — 公開失敗時 (detail に error 情報)
- `connector.updated` — コネクタ設定変更時
- `connector.tested` — テスト送信時

---

## D. ワークフロー履歴の確認

投稿詳細ページの「History」セクション:
- 各遷移が時系列で表示される
- reject の場合は理由 (reason) がイタリック体で表示
- approve のコメントも表示される

API でも確認可能:
```powershell
# 投稿詳細に workflowEvents 配列が含まれる
Invoke-RestMethod http://localhost:3001/api/posts/<id>
```

---

## E. リセット手順

デモをやり直す場合:

```powershell
# DB を削除して再 seed
Remove-Item server/.data/app.db -ErrorAction SilentlyContinue
npm run db:migrate -w server
npm run seed
```
