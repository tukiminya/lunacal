![LunaCal header](assets/header.png)

# LunaCal

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/tukiminya/lunacal)

個人セルフホスト向けのシンプルな予約受付アプリ。単一の Cloudflare Worker 上で静的 SPA と API の両方を配信し、Cloudflare D1 / KV / Images を利用して予約・プロフィールアイコン（AVIF 圧縮して D1 に base64 保存）・複数アカウントの Google Calendar 連携を管理、管理画面を Cloudflare Access で保護します。

## 技術スタック

- **TypeScript & pnpm**
- **Effect.ts (`effect@4`)**: `HttpApi` / `HttpApiBuilder` / `HttpApiClient` / `@effect/sql-d1`
- **TanStack Router** (file-based routing) + **TanStack Query**
- **Tailwind CSS v4**
- **Cloudflare Workers** (単一 Worker: `@cloudflare/vite-plugin` + Workers Assets SPA + `/api/*` Worker ハンドラ)
- **Cloudflare D1** (予約・イベント・受付時間・Google カレンダー連携情報・プロフィールアイコンの base64 データ)
- **Cloudflare KV** (`OAUTH_KV`: Google OAuth 2.0 の一時的な `state` / PKCE `codeVerifier` 管理)
- **Cloudflare Images Binding** (`IMAGES`: アイコン画像を 512×512 の AVIF へ圧縮し、圧縮後の画像のみ base64 化して D1 に保存)
- **Cloudflare Turnstile** (予約リクエスト・予約確定前のボット検証、ローカル `vite dev` では自動バイパス)
- **Cloudflare Access** (`Cf-Access-Jwt-Assertion` / `CF_Authorization` JWT を JWKS で検証)
- **Better Auth OAuth2 (`@better-auth/core/oauth2`)** (Google OAuth 2.0 + PKCE + トークンリフレッシュ)

## 機能

### 公開予約画面
- `/` — プロフィール（アイコン・表示名・自己紹介）と公開中の予約メニュー一覧（承認制バッジ・会議場所ロゴ付き）
- `/book/$slug` — Cal.com 風 3 ペイン予約画面（月カレンダー、タイムゾーン切替、12h/24h 切替、Google Calendar 含むリアルタイム空き枠判定、二乗和ベースのおすすめ日程・おすすめ時間帯レコメンド、Turnstile ボット検証、予約フォーム、二重予約の原子チェック）
- `/bookings/$uid` — 予約確認・管理ページ（承認待ち/確定/リスケ依頼中の状態表示、`.ics` ダウンロード、URL コピー、ホストからのリスケ依頼に対する日時再選択、予約者セルフキャンセル・Google Calendar 予定削除連携）

### 管理画面 (`/admin`, Cloudflare Access 保護)
- `/admin` — 予約一覧（今後の予約 / 承認待ち / リスケ依頼中 / 過去の予約 / キャンセル済み / すべて）と承認・リスケ依頼・キャンセル管理
- `/admin/event-types` — 予約メニューの作成・編集・公開/非公開切替・**会議場所（Google Meet / URL / Plain Text、Discord/Slack ロゴ自動表示）**・**Dynamic 所要時間**・**使用する受付時間スケジュール選択**・**承認制（Approved 待ち）設定**・削除・URL コピー
- `/admin/availability` — **複数の受付時間スケジュール管理**（曜日ごとの複数時間帯・一括適用・曜日コピー）と特定日の例外設定（終日休み / 特別受付時間）
- `/admin/calendars` — **Google Calendar 複数アカウント連携**（アカウント追加、カレンダーごとの重複チェック ON/OFF、新規予約の書き込み先アカウント/カレンダー選択、再同期、連携解除）
- `/admin/settings` — プロフィールアイコン（AVIF 自動圧縮・D1 保存）・表示名・自己紹介・基準タイムゾーン設定

## ローカル開発

ローカル開発の管理者認証バイパスおよび Cloudflare Turnstile 検証バイパスは Vite の `import.meta.env.DEV`（`vite dev` 時のみ `true`、本番ビルド `vite build` では静的に `false`）で自動判定されます。

```bash
# 1. Node.js / pnpm のセットアップ（mise.toml を使用）
mise install

# 2. 依存関係のインストール
pnpm install

# 3. ローカル D1 マイグレーション適用（スキーマ作成 + 初期シード）
pnpm db:migrate:local

# 4. Google Calendar 連携をローカルで試す場合は .dev.vars に設定
cp .dev.vars.example .dev.vars
# GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET を記入

# 5. 開発サーバー起動（単一 Worker + Vite HMR + ローカル D1/KV）
pnpm dev
```

## テスト・ビルド

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## ワンクリックでデプロイ（Deploy to Cloudflare）

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/tukiminya/lunacal)

上のボタンをクリックすると、自身の GitHub / GitLab アカウントへのリポジトリ複製、D1 データベース・KV Namespace の自動作成、D1 マイグレーションの適用、Cloudflare Workers へのビルド＆デプロイを画面の案内に従って実行できます。

デプロイ時またはデプロイ後に、Cloudflare Dashboard（Worker の **Settings → Variables and Secrets**）で以下を設定してください（詳細手順は下記の「手動での Cloudflare デプロイ手順」も参照してください）：

- **Cloudflare Access（管理画面 `/admin` 保護用・必須）**:
  - `CF_ACCESS_TEAM_DOMAIN`: 例 `your-team.cloudflareaccess.com`
  - `CF_ACCESS_AUD`: Cloudflare Access アプリケーションの AUD Tag
  - `CF_ACCESS_ALLOWED_EMAILS` (任意): 許可する管理者メールアドレス
- **Cloudflare Turnstile（予約フォームのボット検証用・必須）**:
  - `TURNSTILE_SITE_KEY` (変数) / `TURNSTILE_SECRET_KEY` (シークレット)
- **Google Calendar 連携（任意）**:
  - `GOOGLE_CLIENT_ID` (シークレット) / `GOOGLE_CLIENT_SECRET` (シークレット)
  - `GOOGLE_OAUTH_REDIRECT_URI` (任意): 例 `https://<your-worker-domain>/api/admin/google/callback`

## GitHub Actions による自動デプロイ（推奨）

Cloudflare リソース（Worker・カスタムドメイン・D1・KV・Access・Turnstile）は `infra` リポジトリの OpenTofu で管理し、bindings・環境変数・D1 マイグレーション・デプロイは `wrangler` と `.github/workflows/deploy.yml` で管理します。

1. **`infra` リポジトリでリソースを作成（`tofu apply`）**し、出力値（`tofu output -json lunacal` / `tofu output -raw cloudflare_account_id`）を確認します。
2. **Cloudflare Dashboard で LunaCal デプロイ用の API Token を手動作成**します（`tfstate` にトークン値が残らないよう Terraform では新規発行しません）。必要な最小権限:
   - Account: `Workers Scripts: Edit`, `D1: Edit`, `Workers KV Storage: Edit`, `Workers Observability: Edit`
3. **`lunacal` リポジトリの Settings → Environments → `production`** に以下を登録します:
   - **Variables**:
     - `CLOUDFLARE_ACCOUNT_ID`: Cloudflare アカウント ID
     - `D1_DATABASE_ID`: `lunacal-db` の D1 Database ID
     - `OAUTH_KV_ID`: `lunacal-oauth` の KV Namespace ID
     - `CF_ACCESS_TEAM_DOMAIN`: 例 `tukimi.cloudflareaccess.com`
     - `CF_ACCESS_AUD`: Cloudflare Access アプリケーションの AUD Tag
     - `CF_ACCESS_ALLOWED_EMAILS` (任意): 許可する管理者メールアドレス
     - `TURNSTILE_SITE_KEY`: Turnstile の Site Key
     - `GOOGLE_OAUTH_REDIRECT_URI` (任意): 例 `https://cal.tuki.dev/api/admin/google/callback`
   - **Secrets**:
     - `CLOUDFLARE_API_TOKEN`: 手順 2 で作成した API Token
     - `TURNSTILE_SECRET_KEY`: Turnstile の Secret Key
     - `GOOGLE_CLIENT_ID` (任意): Google OAuth Client ID
     - `GOOGLE_CLIENT_SECRET` (任意): Google OAuth Client Secret
4. `main` への push または Actions タブの **Deploy → Run workflow** で、テスト → `wrangler.jsonc` 反映 → ビルド → 本番 D1 マイグレーション → Worker デプロイが自動実行されます。

## 手動での Cloudflare デプロイ手順

1. **D1 データベース・KV Namespace を作成**
   ```bash
   pnpm wrangler d1 create lunacal-db
   pnpm wrangler kv namespace create OAUTH_KV
   ```
   出力された `database_id` と KV `id` を `wrangler.jsonc` に設定します。
   プロフィールアイコンの AVIF 圧縮には `wrangler.jsonc` の `images` バインディング（Cloudflare Images Transformations：月 5,000 変換まで無料）を利用します。ローカル開発時に AVIF エンコードがローカルシミュレータで動かない場合は `wrangler.jsonc` の `images` に `"remote": true` を追加してください。

2. **本番 D1 へマイグレーション適用**
   ```bash
   pnpm db:migrate:remote
   ```

3. **Cloudflare Access の設定**
   - Cloudflare Zero Trust Dashboard → **Access** → **Applications** → **Self-hosted** アプリケーションを作成し、`/admin*` および `/api/admin*` を保護します。
   - 以下を `wrangler.jsonc` の `vars` または `wrangler secret put` に設定します:
     - `CF_ACCESS_TEAM_DOMAIN`: `your-team.cloudflareaccess.com`
     - `CF_ACCESS_AUD`: `<Application AUD Tag>`
     - `CF_ACCESS_ALLOWED_EMAILS` (任意): `admin@example.com`

4. **Cloudflare Turnstile の設定（予約前ボット検証）**
   - Cloudflare Dashboard → **Turnstile** でウィジェットを作成し、対象ドメインを登録します。
   - `TURNSTILE_SITE_KEY` を `wrangler.jsonc` の `vars` に設定し、シークレットキーを登録します:
     ```bash
     pnpm wrangler secret put TURNSTILE_SECRET_KEY
     ```
   - ローカル開発 (`pnpm dev`) では自動的にバイパスされます。

5. **Google Calendar OAuth 2.0 の設定**
   - Google Cloud Console で Google Calendar API を有効化し、OAuth 2.0 クライアント ID (Web アプリケーション) を作成します。
   - 承認済みリダイレクト URI に `https://<your-domain>/api/admin/google/callback`（ローカル用は `http://localhost:5173/api/admin/google/callback`）を追加します。
   - シークレットを登録します:
     ```bash
     pnpm wrangler secret put GOOGLE_CLIENT_ID
     pnpm wrangler secret put GOOGLE_CLIENT_SECRET
     ```

6. **単一 Worker としてデプロイ**
   ```bash
   pnpm deploy
   ```
