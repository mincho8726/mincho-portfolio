# 訪問予約 自動可否判定ツール（visit-booking-automation）

Lステップから送られてくる訪問予約リクエストを受け取り、

1. 基準オフィスから訪問先までの移動時間を計算（Google Maps Distance Matrix API）
2. Googleカレンダーの空き状況を確認
3. 移動時間込みで予約可否を自動判定
4. 成立時はGoogleカレンダーへ自動登録
5. 不成立時は代替候補日時を自動で探して提示

を行うAPIサーバーです。提案資料「訪問予約 自動可否判定ツール」の初期開発範囲（5機能）に対応します。

## 全体の流れ

```
LINE公式アカウント（お客様）
      ↓
  Lステップ（日時・住所をヒアリングし、Webhookアクションで本サーバーへPOST）
      ↓
  visit-booking-automation（本リポジトリ）
      ├─ Google Maps Distance Matrix API … 移動時間を計算
      └─ Google Calendar API … 空き確認・予定登録
      ↓
  判定結果（確定 or 代替候補）をJSONで返す
      ↓
  Lステップが reply_text をそのままLINEで返信
```

## セットアップ

### 1. 依存パッケージのインストール

```bash
npm install
```

Node.js 18以上が必要です。

### 2. 環境変数の設定

```bash
cp .env.example .env
```

`.env` の各項目を埋めてください。詳細な取得方法は次の「Google側の準備」を参照してください。

### 3. Google側の準備

#### Google Maps Platform APIキー（移動時間計算用）

1. Google Cloud Consoleでプロジェクトを作成（または既存のものを利用）
2. 「Distance Matrix API」を有効化
3. APIキーを発行し、`GOOGLE_MAPS_API_KEY` に設定
   - 本番運用時は、キーにHTTPリファラー制限やIP制限をかけることを推奨します

#### Googleカレンダー連携用サービスアカウント

1. Google Cloud Consoleで「サービスアカウント」を作成
2. JSON形式のキーを発行してダウンロード
   - ローカル開発: `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` にファイルパスを設定
   - デプロイ環境: JSONの中身を1行にして `GOOGLE_SERVICE_ACCOUNT_KEY_JSON` に設定（Secret Manager等での管理を推奨）
3. 予約を登録したいGoogleカレンダーの「設定と共有」から、サービスアカウントのメールアドレス（`xxx@xxx.iam.gserviceaccount.com`）を **「予定の変更」権限** で共有に追加
4. そのカレンダーのカレンダーID（「カレンダーの統合」に表示される、`xxxx@group.calendar.google.com` のような文字列）を `GOOGLE_CALENDAR_ID` に設定

これでドメイン全体への権限委任（Domain-Wide Delegation）なしに、特定のカレンダーだけを安全に操作できます。

### 4. ローカルで起動

```bash
npm run dev
```

`http://localhost:8080/health` にアクセスして `{"status":"ok"}` が返れば起動成功です。

### 5. テスト

移動時間計算ロジック・空き判定ロジック・代替候補探索ロジックの単体テストです（外部APIは呼び出しません）。

```bash
npm test
```

## API仕様

### `POST /api/bookings/check`

Lステップの「Webhookを送る」アクションから呼び出すエンドポイントです。

**ヘッダー**

| ヘッダー | 説明 |
|---|---|
| `Content-Type` | `application/json` |
| `X-Webhook-Secret` | `.env` の `WEBHOOK_SHARED_SECRET` と同じ値 |

**リクエストボディ**

```json
{
  "date": "2026-08-28",
  "startTime": "14:00",
  "endTime": "15:00",
  "address": "神奈川県横浜市西区みなとみらい1-1-1",
  "customerName": "山田様",
  "notes": "初回相談"
}
```

**レスポンス（確定した場合）**

```json
{
  "result": "confirmed",
  "reply_text": "ご予約が確定しました。\n日時: 8月28日(金) 14:00〜15:00\n...",
  "travel_minutes": 32,
  "event_id": "abc123",
  "event_link": "https://calendar.google.com/..."
}
```

**レスポンス（不成立で代替候補がある場合）**

```json
{
  "result": "unavailable",
  "reason": "conflict",
  "reply_text": "誠に恐れ入りますが...\n1. 8月28日(金) 15:30〜16:30\n2. ...",
  "travel_minutes": 32,
  "alt1_date": "2026-08-28", "alt1_start": "15:30", "alt1_end": "16:30",
  "alt2_date": "2026-08-29", "alt2_start": "10:00", "alt2_end": "11:00",
  "alt3_date": "", "alt3_start": "", "alt3_end": ""
}
```

`reason` は `conflict`（既存予定と重複）または `outside_working_hours`（勤務時間外）です。
代替候補が見つからない場合、`alt1_date` 等は空文字になります。

`reply_text` はLINEにそのまま返信できる文面になっているため、Lステップ側での文面組み立ては不要です。

## Lステップ側の設定手順

1. LINEのリッチメニューやシナリオで、お客様から「希望日」「開始時刻」「終了時刻」「住所」「氏名」をヒアリングし、それぞれ友だちパラメータに保存する
2. シナリオに「Webhookを送る」アクションを追加
   - URL: `https://<デプロイ先のドメイン>/api/bookings/check`
   - メソッド: `POST`
   - ヘッダー: `Content-Type: application/json` / `X-Webhook-Secret: <WEBHOOK_SHARED_SECRETの値>`
   - ボディ: 上記のJSON形式で、値の部分にヒアリングしたパラメータを差し込む
3. 「レスポンス取得」設定で、返ってきたJSONの各キー（`result` / `reply_text` / `alt1_date` など）を友だちパラメータにマッピングする
4. `result` の値で分岐（`confirmed` / `unavailable` / `error`）し、いずれの場合も `reply_text` パラメータをそのままLINEメッセージとして送信する

## デプロイ

`Dockerfile` を同梱しています。Cloud Run・Render・Railway等、コンテナをHTTPSで公開できる環境であればそのまま利用できます。

```bash
npm run build
docker build -t visit-booking-automation .
docker run --env-file .env -p 8080:8080 visit-booking-automation
```

環境変数はデプロイ先のSecret管理機能（Cloud RunのSecret Manager連携など）を使い、`.env` ファイルをそのままイメージに含めないようにしてください。

## 初期開発範囲との対応

提案資料の「初期開発範囲」5項目と、本リポジトリの実装対応は以下の通りです。

| 提案書の項目 | 実装 |
|---|---|
| 基準オフィスからの移動時間計算 | `src/services/maps.ts`（Distance Matrix API） |
| Googleカレンダー空き確認 | `src/services/calendar.ts`（Freebusy API） |
| 予約可否判定 | `src/logic/schedule.ts` + `src/logic/bookingService.ts` |
| カレンダー自動登録 | `src/services/calendar.ts`（Events insert） |
| 代替日時候補の提示 | `src/logic/bookingService.ts`（`findAlternatives`） |

## 将来拡張（未実装・提案書の「今後対応可能」に対応）

- 直前予定の場所 → 訪問先の移動時間反映
- 訪問先 → 次の予定の移動時間反映
- 複数スタッフのカレンダー横断確認
- 対応可能スタッフの自動割り当て

これらは `GOOGLE_CALENDAR_ID` を単一カレンダー前提で設計している現在の構造を、スタッフ配列・直前予定取得ロジックへ拡張することで対応可能です。
