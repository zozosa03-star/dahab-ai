# GitHub App connection and project publishing

## Goal

Let the authenticated Dahab AI owner save a generated project from the private BrowserPod workspace into a selected GitHub repository without copying files manually. The connection is authorized once and reused; the browser never receives an installation token or App private key.

## Connection design

Use a GitHub App installation, not a classic personal access token.

Required GitHub App permissions:
- Metadata: read-only (required by GitHub).
- Contents: read and write (list repository contents and create project commits).
Optional permissions only when a later feature needs them:
- Actions: read-only for CI status.
- Pull requests: read and write only if Dahab AI will open or update PRs.

Installation flow:
1. Owner chooses the GitHub account/organization and installs the Dahab AI GitHub App for selected repositories.
2. GitHub redirects to a fixed HTTPS callback with a short-lived installation authorization code/state.
3. Worker validates one-time state, exchanges the code server-side, and stores only the installation reference and encrypted credentials in the server secret store.
4. Owner selects an allowlisted repository from the installation's accessible repositories.
5. Dahab AI performs a read-only repository check and reports the exact granted permissions.
6. Reuse the installation connection for future operations; do not ask for tokens on each project.

The GitHub App ID, client ID/secret (if using the user authorization flow), private key, callback URL and webhook secret are server-side configuration only. Never place them in React, D1 plaintext, prompts, logs, or chat. Never ask the owner to paste credentials into this conversation.

## Implemented read-only verification step

The Worker now exposes an owner-authenticated `GET /api/owner/github/app` endpoint when `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` are configured as server-side secrets. It creates a short-lived RS256 App JWT inside the Worker and calls GitHub's `GET /app` endpoint. The private key and JWT are never returned to the browser.

The owner dashboard includes buttons to verify the App and list its installations. `GET /api/owner/github/installations` returns installation/account metadata and permission scopes, without returning credentials. For a selected installation, `GET /api/owner/github/installations/:id/repositories` first verifies that the installation belongs to this App and is not suspended, then mints a short-lived installation token inside the Worker and uses it to list accessible repositories. The token is never returned or persisted. The UI displays repository names, default branches and whether Contents write permission is granted. It can also list branches for a selected repository after verifying that repository through the installation token. Branch discovery is read-only: it does not yet save project files or make commits, and `executionReady` remains false.

## Project save flow

1. BrowserPod exports its validated v2 project bundle (text files plus bounded binary assets).
2. Worker validates the bundle again: path traversal, absolute paths, duplicate paths, file count, per-file and aggregate size, and Base64 integrity.
3. Owner selects repository, branch, destination folder and commit message.
4. Show a preview of files to add/update/delete. Deletions are opt-in and off by default.
5. Require a separate explicit confirmation for the commit.
6. Create a Git tree and commit atomically against the selected branch; use the latest branch SHA as the parent and reject stale updates rather than silently overwriting concurrent work.
7. Read back the commit/tree and return repository URL, branch, commit SHA and changed-file count.

No repository should be made public, no new repository created, and no deployment triggered as a side effect of saving files. Publishing/deployment remains a separate owner-approved action.

## Security and limits

- Authenticate every endpoint with the Dahab AI owner session.
- Bind every installation to the authenticated owner and enforce an explicit repository allowlist.
- Mint short-lived installation access tokens server-side and never return them to the client.
- Restrict outbound requests to api.github.com and the configured GitHub API endpoints; do not expose a generic URL fetcher.
- Rate-limit connection and write endpoints; audit repository, branch, commit SHA, file count and result without logging secrets or file contents.
- Reject symlinks, unsafe paths, oversized files and unsupported binary types.
- Require explicit confirmation before commit. Require a separate approval before public release, deployment, deletion, or changes to production.
- Do not fall back to paid services or request a paid plan.

## Honest implementation status

This document is an implementation contract, not a live connection. The current repository does not yet contain a Dahab AI GitHub App callback, installation-to-owner binding persisted across sessions, encrypted credential persistence, full repository/branch selection state, project bundle upload, Git tree/commit adapter, or read-back verification. The GitHub connector used by ChatGPT to edit this repository is separate from Dahab AI's own runtime and cannot be treated as an in-app connection. Do not show GitHub as connected or project publishing as available until the complete flow is implemented and tested against a real test repository.
