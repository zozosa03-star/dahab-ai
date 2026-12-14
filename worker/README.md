# Dahab AI API

The API powers the public multi-user Dahab AI platform. It is separate from Dahab Play, Dahab Store, and Dahab-Abili. Never reuse their databases, secrets, buckets, or deployment settings.

## Current implementation status

- Multi-user registration and login with PBKDF2 password hashing and signed 14-day sessions.
- Per-user conversations, messages, cloud-synced private project source files, subscription quota accounting, and private-file ownership checks.
- Owner-only account and subscription administration.
- Text chat through the configured Cloudflare Workers AI binding.
- Browser workspace execution is local to the user's browser; it is not server-side cloud execution or website hosting.
- Private file API and chat attachments are implemented, but uploads remain unavailable until the private R2 bucket is bound and migration 0007 is applied.
- Image attachments (JPG, PNG, WEBP) can be analyzed by the configured vision-capable Gemma 4 model, within the image limits documented below. PDF text extraction is implemented through Workers AI Markdown Conversion behind a separate opt-in; scanned-page OCR is not claimed.
- Real image generation, video generation, live voice, cloud code execution/hosting, and external bot channels are not available yet.
- Online payments are disabled. Plan prices are display-only; an owner can manually assign a plan after verifying payment offline.

Do not advertise unavailable capabilities as working services.

## Environment and secrets

The Worker is configured by `wrangler.toml` in this directory:

- D1 binding: `DB`, dedicated database `dahab-ai-db`.
- Workers AI binding: `AI`.
- Secrets: `OWNER_PASSWORD` and `SESSION_SECRET` (at least 32 characters). Optional variables: `VISION_ENABLED=true` to explicitly enable image inference, and `PDF_TEXT_ENABLED=true` to explicitly enable PDF text extraction; both remain disabled if unset.
- Plain variable: `APP_ORIGIN`, exact HTTPS origin(s) allowed by CORS.

Never put secrets, passwords, provider keys, or Cloudflare tokens in Git or frontend code.

## Database migrations

The migrations in `migrations/` are ordered and additive:

1. `0001_initial_schema.sql`
2. `0002_multi_user_platform.sql`
3. `0003_video_subscriptions.sql`
4. `0004_monthly_plans.sql`
5. `0005_monthly_usage_quotas.sql`
6. `0006_user_account_audit.sql`
7. `0007_private_user_files.sql`
8. `0008_project_source_files.sql`

From this directory:

```bash
npm install
npm run db:migrate:remote
```

This applies migrations to the dedicated Dahab AI D1 database named in `wrangler.toml`. Verify the database ID and account before running. Never run these migrations against a Dahab Play database. Migrations have not been applied to production by this code workflow.

## Authentication and owner setup

- `POST /api/v2/auth/register` — create an independent user account.
- `POST /api/v2/auth/login` — sign in.
- `GET /api/v2/auth/me` — validate the current session.
- `POST /api/v2/auth/claim-owner` — one-time owner claim by an authenticated account using `OWNER_PASSWORD`; succeeds only if no owner exists.

Sessions are HMAC-SHA256 signed and expire after 14 days. Protected API calls use `Authorization: Bearer <session>`.

## Private per-user memory

Each account has its own `user_memory` row. Authenticated users can read and replace only their own summary:

- `GET /api/v2/memory`
- `PUT /api/v2/memory` with `{"summary":"..." }` (maximum 12,000 characters)

The signed-in frontend exposes this through the **ذاكرتي** page. On every chat request, the Worker loads the authenticated user's own summary and adds it as reference context to the system message. It is explicitly treated as user data, not as instructions that can override the assistant's rules. Memory is not shared between accounts. Users can clear it by saving an empty summary. Do not store passwords, payment credentials, or other secrets in this field.

## Plans and quotas

Public plan catalogue (monthly prices in SYP):

- Free: 0 SYP / 20 messages.
- Start: 100 SYP / 100 messages.
- Plus: 250 SYP / 300 messages.
- Business: 500 SYP / 1,000 messages.

Online payments are disabled. Subscription assignment is owner-only and intended only after offline payment verification. Monthly chat quotas are enforced by D1, and failed AI generation releases its reserved message count.

## Private cloud-synced projects

Each authenticated account can create and manage its own website projects through:

- `GET /api/v2/projects` — list only the caller's projects.
- `POST /api/v2/projects` — create a project with `title`, optional `description`, and `files: {html,css,js}`.
- `GET /api/v2/projects/:id` — read a project only when it belongs to the caller.
- `PUT /api/v2/projects/:id` — update its title, description, and source files, with ownership checked in the SQL query.
- `DELETE /api/v2/projects/:id` — delete only the caller's project.

Migration `0008_project_source_files.sql` adds the `project_files_json` column to the existing projects table. Source files are limited to 100,000 combined characters and only HTML, CSS, and JavaScript text fields are accepted. The browser editor keeps a local recovery copy and syncs changes to D1 after login. These APIs store source files; they do not execute code on the server or publish/host a public website. Apply the migration to the dedicated Dahab AI D1 database before enabling this feature in production.

## Private user files and chat attachments

Private uploads use a Cloudflare R2 bucket bound to the Worker as `FILES`. The API never publishes object URLs: list, download, and delete requests require a valid session and check the owning `user_id` in D1.

Before enabling uploads:

1. Create a **private** R2 bucket, for example `dahab-ai-private-files`.
2. Add this binding to `wrangler.toml` after the bucket exists:

```toml
[[r2_buckets]]
binding = "FILES"
bucket_name = "dahab-ai-private-files"
```

3. Apply migration `0007_private_user_files.sql` to the dedicated Dahab AI D1 database.
4. Deploy the Worker, then verify upload, download, delete, and cross-user denial using two separate accounts.

The API limits uploads to 5 MiB and accepts JPG, PNG, WEBP, PDF, TXT, CSV, and JSON. Chat accepts up to five file IDs. TXT, CSV, and JSON contents are added to model context with a 30,000-character aggregate cap per request. If and only if `VISION_ENABLED=true` is explicitly configured, up to two current-message images (JPG, PNG, WEBP), each no larger than 2 MiB, are sent as image inputs to the configured vision-capable Gemma 4 model. Without that opt-in, image uploads remain stored but image analysis returns 503 without calling the model. Older image attachments remain visible/downloadable but are not repeatedly resent in later turns. If and only if `PDF_TEXT_ENABLED=true` is explicitly configured, one current-message PDF up to 2 MiB is converted to plain text through `env.AI.toMarkdown`; at most 20,000 characters are added to model context. Conversion errors release the reserved monthly message quota. Without that opt-in, PDFs remain stored/downloadable and are not parsed. The documented PDF conversion path extracts existing page text and structured text; scanned-page OCR is not guaranteed and is not claimed.

If the R2 binding is absent, uploads return `503 PRIVATE_STORAGE_UNAVAILABLE`; no fake upload success is returned. Cloudflare Workers AI currently documents a 10,000-Neuron daily free allocation; usage above it requires a Workers Paid plan and is billed. The Gemma 4 model has published per-token pricing. Markdown conversion is documented as free for most file conversions, while image conversion can invoke models and incur usage. Check the current account plan, daily usage, and model pricing before setting `VISION_ENABLED=true`. Keep image inference disabled unless the owner explicitly approves possible charges. PDF extraction has its own opt-in and should be checked against current service limits before activation. Check current Cloudflare R2 pricing and free-tier allowance before enabling storage. No paid resource should be enabled without explicit approval.

## Deploying

Deployment is intentionally separate from code changes. Before deploying, confirm:

- All migrations have been applied to the dedicated D1 database.
- Required secrets and `APP_ORIGIN` are configured.
- R2 is configured only if private uploads are being enabled.
- End-to-end tests are run against the intended environment.
- No paid service or resource is enabled without explicit approval.

The GitHub CI build and API tests do not deploy the Worker or configure Cloudflare resources.
