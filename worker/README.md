# Dahab AI API

Private API for Dahab AI. This Worker and its D1 database are independent from Dahab Play. Never reuse Dahab Play resources.

## Authentication

- `GET /api/health` is public and returns only service status.
- `POST /api/login` accepts `{ "password": "..." }` and returns a signed owner session.
- `POST /api/guest/session` returns a two-hour, chat-only guest session. Guest chat is limited to 20 messages per IP per UTC day; only a one-way hash of the IP is stored.
- Guest sessions can call only `POST /api/chat`; all project, owner, integration, and account routes remain owner-protected.
- Owner sessions are HMAC-SHA256 signed and expire after 30 days.
- The Worker requires the secrets `OWNER_PASSWORD` and `SESSION_SECRET` (at least 32 characters), plus the plain variable `APP_ORIGIN` set to the exact HTTPS origin of the Dahab AI frontend.
- Never put passwords, session secrets, provider keys, or Cloudflare tokens in Git or frontend code.

## D1 database setup

The D1 binding in `wrangler.toml` is named `DB` and points to the dedicated database `dahab-ai-db`.

From this directory, install dependencies and apply the checked-in migration to the remote Dahab AI database:

```bash
npm install
npm run db:migrate:remote
```

The initial migration is `migrations/0001_initial.sql`. The guest quota migration is `migrations/0002_guest_chat_quota.sql`. Both create project/job/asset and guest usage storage. Apply the guest quota migration to the dedicated Dahab AI D1 database before enabling guest chat; never apply it to a Dahab Play database.

## API

- `GET /api/health` — public health status.
- `POST /api/login` — owner password login; returns a 12-hour bearer session.
- `GET /api/me` — validates the owner session.
- `GET /api/projects` — list up to 100 projects.
- `POST /api/projects` — create a project with a title and optional description.
- `DELETE /api/projects/:uuid` — delete one project.

## AI provider status

The current frontend still contains a placeholder for chat and the image, video, audio, and code sections are not connected to generation providers. They must remain clearly marked as unavailable until a provider is selected, its secret is configured on the Worker, and each end-to-end workflow is implemented and tested. Do not represent a placeholder as a working AI feature.
