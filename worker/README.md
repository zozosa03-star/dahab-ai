# Dahab AI API

Private API starter for Dahab AI. This Worker is separate from Dahab Play.

## Security model

- Every `/api/*` route except the non-sensitive health check requires a valid Cloudflare Access JWT.
- The JWT signature is checked against Cloudflare Access public keys.
- Issuer, audience, expiry, not-before, and the configured owner email are checked.
- Configure a Cloudflare Access application with an allow policy for the owner's email only.
- Keep provider API keys in Worker secrets. Never put secrets in frontend code or Git.

## Setup (new resources only)

1. Create a NEW Cloudflare Worker named `dahab-ai-api`.
2. Create a NEW D1 database named `dahab-ai-db`. Do not select or reuse any Dahab Play resource.
3. Update `database_id` in `wrangler.toml` with the new database ID.
4. Apply `schema.sql` to this new D1 database.
5. Create a Cloudflare Access self-hosted application for the API hostname. Its allow policy must contain only the owner's email.
6. Set Worker variables/secrets: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `OWNER_EMAIL`, and `APP_ORIGIN`.
7. Deploy and test `GET /api/health`, then test a protected endpoint while signed in through Cloudflare Access.

## API

- `GET /api/health` — public health status only; returns no personal data.
- `GET /api/me` — owner identity check.
- `GET /api/projects` — list the owner's projects.
- `POST /api/projects` — create a project with `title` and optional `description`.
- `DELETE /api/projects/:uuid` — delete a project.

The API intentionally does not pretend to generate AI content yet. Image, video, audio, chat, and code providers will be integrated server-side after provider selection and secure credentials are configured.
