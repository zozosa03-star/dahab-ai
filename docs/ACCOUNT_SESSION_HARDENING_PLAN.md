# Account Session Hardening — Preview Implementation Plan

## Current verified state

- Email/password registration and login now issue opaque account sessions in Secure, HttpOnly, SameSite=Lax cookies; they no longer return account bearer tokens.
- Google OAuth callback now sets the same session cookie and redirects to the clean application URL without placing an account token in the URL fragment.
- `verifyAccountSession` authenticates through the cookie's SHA-256 hash and an unexpired, non-revoked D1 session row.
- POST `/api/auth/logout` revokes the matching D1 session and clears the cookie. The client keeps its signed-in state if the server reports logout failure.
- The browser client no longer reads or writes `dahab_account_session` in localStorage and uses same-origin cookie requests.
- The Pages Function preserves Cookie and Set-Cookie through the same-origin proxy; deployed Preview behavior still needs end-to-end verification.
- D1 migrations `0004_email_password_accounts.sql`, `0005_auth_rate_limits.sql`, and `0006_account_sessions.sql` exist in source but have not been applied to remote D1.

## Target design

1. Use a host-only, Secure, HttpOnly, SameSite=Lax cookie for account sessions. Do not put account session tokens in URL fragments, localStorage, or JavaScript-readable storage.
2. Use an opaque random session secret in the browser cookie. Store only a SHA-256 hash of that secret in D1, with user ID, creation time, expiry, and revocation time. This permits server-side logout/revocation and avoids storing a reusable raw session secret in D1.
3. On every authenticated request, hash the cookie secret and look up an unexpired, non-revoked session joined to its user. Reject missing, expired, revoked, malformed, or unknown sessions.
4. Set the cookie on successful email/password registration and login. On Google OAuth callback, set the same cookie and redirect to the clean application URL without an auth token in the fragment.
5. Add a POST logout endpoint that revokes the current session in D1 and clears the cookie. The endpoint rejects cross-site Fetch Metadata and mismatched Origin when those headers are present; strict Origin enforcement through the Pages proxy remains to be completed and tested.
6. Use same-origin requests with credentials enabled where required. Keep the Pages proxy same-origin and preserve `Cookie` and `Set-Cookie` headers.
7. Protect cookie-authenticated state-changing requests with strict same-origin Origin validation (and a CSRF token if any supported client requires cross-site use). Do not use wildcard credentialed CORS.
8. Keep guest chat tokens separate; this change must not silently alter guest-session behavior or owner authorization.

## Required D1 migration (not yet applied)

Add a new forward-only migration after the existing migrations to create an account-session table with:
- primary key: hashed opaque session token;
- foreign key to the account user;
- created-at and expires-at timestamps;
- nullable revoked-at timestamp;
- indexes for user lookup and expiry cleanup.

The migration must be reviewed against the actual remote Preview schema before application. Do not apply migrations to production.

## Implementation sequence

1. Add session-store helpers and migration source.
2. Update email/password and Google OAuth handlers to issue cookies instead of returning account tokens.
3. Update `verifyAccountSession` to authenticate only via the session cookie and D1 session record; explicitly reject legacy bearer account tokens after a coordinated client rollout.
4. Server-side logout and basic cross-site request checks are implemented. Strict Origin/CSRF protection for all cookie-authenticated state-changing routes remains outstanding; do not treat the current checks as a complete CSRF defense.
5. Update the React client to restore the session via `GET /api/me`, remove all account-token localStorage and URL-fragment handling, use cookie credentials, and call logout.
6. Unit tests cover cookie issuance, Google callback cookie behavior, and server-side logout/revocation. Add explicit tests for expiry, hash-only storage, strict Origin/CSRF rejection, and Pages proxy cookie forwarding.
7. GitHub Actions runs #248, #250, #251, #252, #254, and #255 passed for the current cookie-session changes and web/Worker checks.
8. Only after the remaining code/security checks pass, apply the reviewed migrations to Preview D1 and perform deployed end-to-end tests for register, login, reload persistence, Google login, logout, and revoked-session rejection.

## Safety boundaries

- Preview branch and Preview D1 only.
- No production migration, deployment, merge, secret changes, billing, wallet, or paid API activation.
- Do not claim end-to-end verification until Preview D1 and deployed Preview have both been tested.
