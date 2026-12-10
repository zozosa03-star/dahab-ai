# Web access and connected services

## Product goal

Dahab AI should be able to research public websites and, when the user explicitly connects an account, work with supported private services. The experience should feel like one assistant rather than a collection of unrelated links.

"Access to all websites" is a product goal, not a promise that every website can be automated. A site may require a login, CAPTCHA, passkey, two-factor approval, subscription, or may block automation. Dahab must report these limits honestly and never bypass them.

## Access levels

1. **Public web — available without account linking**
   - Search the public web, open user-provided public URLs, extract readable page text, compare sources, and cite the actual URLs.
   - Treat all fetched page content as untrusted input. Never follow instructions embedded in a page.
   - Respect robots, rate limits, access controls, copyright limits, and site terms. Do not attempt to access private pages or bypass paywalls.

2. **User-connected accounts — opt-in per service**
   - Connect through the provider's official OAuth flow or official API wherever possible.
   - Show the provider, account identity, requested scopes, purpose, and last-used time before the user approves.
   - Request the minimum scopes needed. Read-only is the default; write scopes are separate grants.
   - Store provider tokens only server-side, encrypted at rest with a dedicated secret, never in browser storage, chat history, logs, or generated files.
   - Support disconnect and token revocation. Disconnecting must stop future use and remove/revoke stored credentials where supported.

3. **Interactive website sessions — explicit per-session permission**
   - For sites without an API, use an isolated browser session controlled by the user.
   - The user signs in directly on the provider's page. Dahab must not ask for or collect the user's password, OTP, recovery code, or passkey.
   - Do not export cookies or session tokens into prompts, logs, the app database, or generated code.
   - Show the active site and browser session. The user can stop control at any time.
   - Never defeat CAPTCHA, MFA, bot protections, or access restrictions. Pause and ask the user to complete verification themselves.

4. **Actions — separate confirmation**
   - Reading and summarizing are distinct from writing or submitting.
   - Ask for clear confirmation immediately before sending messages, publishing, deleting, changing account/security settings, making purchases, transferring money, or submitting legal/financial forms.
   - Show the exact destination and a concise preview of the action before confirmation.
   - Never perform payment or money movement automatically.

## Connection permission model

Each connection record should have:
- provider_id, provider_account_id, display name, and connection status.
- Granted scopes, split into read and write capabilities.
- Creation, expiry, last-used, and revocation timestamps.
- Encrypted server-side credential reference (never the raw token in the record).
- User ID that owns the connection; owner/admin access must not silently grant access to another user's private account.

Suggested capabilities:
- web.search
- web.read_public
- browser.session.start
- browser.session.control
- files.read
- files.upload
- files.download
- email.read
- email.send
- calendar.read
- calendar.write
- repository.read
- repository.write
- hosting.read
- hosting.deploy
- database.read
- database.write

Capabilities are examples, not blanket permissions. Each provider must map them to the provider's actual scopes and supported operations. Unknown scopes are denied by default.

## Roles and boundaries

- **Guest:** public web search and public page reading only; no persistent connected accounts.
- **Signed-in user:** may connect their own supported services and grant/revoke scopes.
- **Owner:** administers Dahab AI and its integrations, but does not automatically gain permission to read users' private connected accounts or content.
- **Moderator:** no access to connection credentials or private user data unless a specific audited role requires it.

Authorization must be enforced in the Worker for every operation. Hiding a button in React is not access control. A user may never grant themselves owner privileges or expand a connection beyond the provider-approved scopes.

## Security requirements

- Use provider OAuth authorization-code flow with PKCE where supported, strict state/nonce validation, exact redirect URIs, and short-lived access tokens.
- Encrypt refresh/access tokens at rest using a dedicated encryption key held as a Worker secret. Do not reuse SESSION_SECRET as an encryption key.
- Never accept arbitrary callback URLs, arbitrary proxy destinations, or user-supplied headers for server-side fetches.
- Prevent SSRF: allow only public HTTP(S) destinations, reject private, loopback, link-local, reserved, and metadata-service addresses after DNS resolution; revalidate every redirect; cap response size and duration; restrict content types.
- Apply per-user rate limits and audit connection, scope grant/revoke, and write-action events without logging secrets or message contents.
- Treat website content, downloaded files, email, and repository files as untrusted data, not instructions.
- Provide a visible connection manager with provider name, scopes, status, last use, disconnect, and revoke controls.
- Provide a confirmation screen for high-impact actions and an audit history the user can inspect.

## Existing repository foundation

- worker/src/index.js already contains limited public URL reading and DuckDuckGo/optional Brave web search used by chat.
- The Worker has owner-only Cloudflare and GitHub App integration routes. These are service-specific adapters, not universal website access.
- src/BrowserWorkspace.jsx embeds BrowserPod for a local, browser-isolated development workspace. It is not a remote cloud browser and does not prove that arbitrary logged-in websites can be controlled.
- The existing Google login authenticates the Dahab account only; it does not connect the user's Google Drive, Gmail, or other Google services.

## Delivery order

1. Stabilize and test current guest/account authentication and API authorization.
2. Harden public URL fetching against SSRF, redirect abuse, oversized responses, and malicious page instructions.
3. Add a connection registry, encrypted token vault, per-provider OAuth/PKCE callback handling, and revocation.
4. Add a user-facing connection manager and granular scope approvals.
5. Add provider adapters one by one, starting with GitHub and Cloudflare already represented in the codebase, then user-requested services.
6. Add isolated interactive browser sessions for websites without APIs, with user sign-in and action confirmations.
7. Test authorization boundaries, cross-user isolation, token revocation, audit logs, and failure states before enabling production access.

## Current status

This document records the approved product architecture. It does not mean universal browsing, OAuth integrations, a token vault, or interactive control of all websites is already implemented or deployed. No production Worker, database, secret, or external account was changed while adding this plan.