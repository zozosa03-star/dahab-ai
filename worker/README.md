# Dahab AI API

Private API for Dahab AI. This Worker and its D1 database are independent from Dahab Play. Never reuse Dahab Play resources.

## Authentication

- `GET /api/health` is public and reports whether account authentication is configured.
- `GET /api/auth/google/start` begins Google OpenID Connect sign-in; `GET /api/auth/google/callback` verifies Google's ID token and creates or updates the D1 account.
- Only Google identities with a verified email are accepted. Sessions are HMAC-SHA256 signed, expire after 30 days, and are checked against the current D1 user record on every request.
- The first account matching the configured `OWNER_EMAIL` becomes the owner only when no owner account exists yet. The owner's immutable Google subject is stored in D1; later logins resolve ownership from that subject and stored role, not from a typed name.
- Regular accounts can use chat in this first authentication increment. Owner-only project, integration, DNS, ad, and operations endpoints remain restricted until per-user data isolation and capability checks are implemented.
- `POST /api/login` is disabled (HTTP 410); the separate owner-password login has been removed from the preview UI.
- `POST /api/guest/session` returns a two-hour, chat-only guest session. Guest chat is limited to 20 messages per IP per UTC day; only a one-way hash of the IP is stored.
- Required Worker configuration: secret `SESSION_SECRET` (at least 32 characters), secret `GOOGLE_CLIENT_SECRET`, secret `OWNER_EMAIL`, and variables `GOOGLE_CLIENT_ID` and `GOOGLE_REDIRECT_URI`. The redirect URI must exactly match the Google OAuth client configuration and the preview callback URL. Never put secrets in Git or frontend code.
- Account login stays unavailable until these values are configured and the account D1 migration has been applied. No credentials or remote database changes are made by this branch.

## D1 database setup

The D1 binding in `wrangler.toml` is named `DB` and points to the dedicated database `dahab-ai-db`.

From this directory, install dependencies and apply the checked-in migration to the remote Dahab AI database:

```bash
npm install
npm run db:migrate:remote
```

The initial migration is `migrations/0001_initial.sql`; guest quota is `migrations/0002_guest_chat_quota.sql`; verified Google accounts are `migrations/0003_google_accounts.sql`. Apply migrations only to the dedicated Dahab AI D1 database, never to Dahab Play. The account migration has not been applied remotely by this branch.

## API

- `GET /api/health` — public health status.
- `GET /api/auth/google/start` and `GET /api/auth/google/callback` — Google account sign-in.
- `GET /api/me` — validates the account session and returns the account role.
- `GET /api/projects` — list up to 100 projects.
- `POST /api/projects` — create a project with a title and optional description.
- `DELETE /api/projects/:uuid` — delete one project.

## AI provider status

The current frontend still contains a placeholder for chat and the image, video, audio, and code sections are not connected to generation providers. They must remain clearly marked as unavailable until a provider is selected, its secret is configured on the Worker, and each end-to-end workflow is implemented and tested. Do not represent a placeholder as a working AI feature.


## حماية الميزانية

قبل نشر هذا الفرع، طبّق ترحيل `0007_free_first_ai_usage.sql` على بيئة الاختبار وشغّل `npm test`. استدعاءات النموذج محجوبة افتراضياً ما لم تضبط `AI_FREE_MODE_ENABLED=true` بعد التحقق من حصة Cloudflare المجانية. السقف الإجمالي 25 طلب نموذج يومياً محفوظ في D1. هذا سقف طلبات وليس ضماناً محاسبياً لصفر رسوم؛ راجع `docs/free-first-operating-policy.md`.
