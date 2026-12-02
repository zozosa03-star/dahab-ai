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

The current frontend still contains a placeholder for chat and the image, video, audio, and code sections are not connected to generation providers. They must remain clearly marked as unavailable until a provider is selected, its secret is configured on the Worker, and each end-to-end workflow is implemented and tested. Do not represent a placeholder as a working AI feature.
