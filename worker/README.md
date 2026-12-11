# Dahab AI API

Private API for Dahab AI. This Worker and its D1 database are independent from Dahab Play. Never reuse Dahab Play resources.

## Authentication

- `GET /api/health` is public and returns only service status.
- `POST /api/login` accepts `{ "password": "..." }` and returns a signed owner session.
- Protected routes require `Authorization: Bearer <session>`.
- Sessions are HMAC-SHA256 signed and expire after 12 hours.
- The Worker requires the secrets `OWNER_PASSWORD` and `SESSION_SECRET` (at least 32 characters), plus the plain variable `APP_ORIGIN` set to the exact HTTPS origin of the Dahab AI frontend.
- Never put passwords, session secrets, provider keys, or Cloudflare tokens in Git or frontend code.

## D1 database setup

The D1 binding in `wrangler.toml` is named `DB` and points to the dedicated database `dahab-ai-db`.

From this directory, install dependencies and apply the checked-in migration to the remote Dahab AI database:

```bash
npm install
npm run db:migrate:remote
```

The initial migration is `migrations/0001_initial_schema.sql`. It creates the projects, generation_jobs, and stored_assets tables and their indexes. Do not run it against any Dahab Play database.

## API

- `GET /api/health` — public health status.
- `POST /api/login` — owner password login; returns a 12-hour bearer session.
- `GET /api/me` — validates the owner session.
- `GET /api/projects` — list up to 100 projects.
- `POST /api/projects` — create a project with a title and optional description.
- `DELETE /api/projects/:uuid` — delete one project.

## AI provider status

The multi-user chat route currently calls the configured Cloudflare Workers AI model for text responses. The image, video, live audio, and cloud code-execution sections are not connected to complete generation/execution providers. Keep those sections clearly marked as unavailable until each provider or isolated runner is configured and its end-to-end workflow is implemented and tested. Do not represent a placeholder as a working AI feature.


## Private user file storage

Private uploads use a Cloudflare R2 bucket bound to the Worker as `FILES`. The API never publishes object URLs: every list, download, and delete request requires a valid user session and checks the owning `user_id` in D1.

Before enabling uploads:

1. Create a **private** R2 bucket in the Cloudflare account, for example `dahab-ai-private-files`.
2. Add this binding to `wrangler.toml` after the bucket exists:

```toml
[[r2_buckets]]
binding = "FILES"
bucket_name = "dahab-ai-private-files"
```

3. Apply migration `0007_private_user_files.sql` to the dedicated Dahab AI D1 database.
4. Deploy the Worker, then verify upload, download, and cross-user denial with two separate accounts.

The API currently limits uploads to 5 MiB and accepts JPG, PNG, WEBP, PDF, TXT, CSV, and JSON. Downloads are forced as attachments with `nosniff`. If the R2 binding is absent, uploads return `503 PRIVATE_STORAGE_UNAVAILABLE`; no fake upload success is returned.

Creating the bucket and applying migrations are operational steps and are intentionally not performed automatically. Check current Cloudflare R2 pricing and free-tier allowance before enabling storage; no paid resource should be enabled without approval.


## Chat attachments

The chat endpoint accepts an optional `fileIds` array (up to five IDs). Each ID is resolved against the authenticated user's own `user_files` rows; foreign or missing files are rejected. Attachment metadata is stored in the message's existing `attachments_json` column and returned with conversation history. TXT, CSV, and JSON file contents are read from the private R2 object and added to model context, with a 30,000-character aggregate cap per request. Image and PDF files are retained and shown as attachments, but this text-only chat model does not perform OCR or image understanding on them.
