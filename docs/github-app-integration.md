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

## Current implementation status

Implemented on the development branch:
- Server-side App identity verification using a short-lived RS256 App JWT.
- Listing installations, checking installation status and Contents permission, and listing accessible repositories and branches using short-lived installation tokens that never reach the browser.
- Owner UI can choose an already-listed repository branch and, after typing the exact confirmation phrase `COMMIT_PROJECT_FILES`, save the exported BrowserPod v2 project bundle (text files and binary assets), or the currently generated text files, as one Git commit.
- The Worker validates every relative path, rejects traversal, absolute paths, backslashes, duplicate paths and unsafe path segments, and limits the upload to 250 files, 1 MiB per text file, 2 MiB per binary asset, 8 MiB of binary assets, and 10 MiB total decoded content.
- The commit is based on the selected branch's current commit, creates a Git tree and commit, then advances the branch without force-pushing. GitHub branch protection and non-fast-forward conflicts are not bypassed.
- After updating the branch, the Worker reads the branch ref and commit back from GitHub and confirms that the branch points to the new commit and that the commit references the expected tree before returning `saved: true`. Unverified outcomes return a recovery-required error with the commit SHA instead of claiming success.
- The BrowserPod export now passes its full v2 bundle to the GitHub save UI, including binary assets.
- Binary assets are uploaded as Git blobs using Base64 and referenced by SHA in the Git tree; text files are added directly to the tree.
- The UI and API explicitly report that saving files does not execute the project or deploy it.

Still not implemented or verified:
- GitHub App installation callback/OAuth handoff and durable installation-to-owner binding across sessions.
- Encrypted credential persistence (the current flow avoids persistence and mints a short-lived installation token per request).
- Real GitHub App end-to-end testing against a separately installed test App and repository.
- A guided conflict-resolution/retry interface. If read-back fails after a commit attempt, the owner UI now shows the commit SHA and automatically refreshes the selected repository's branch list before another save can be attempted.
- Pagination is implemented for installations, repositories, and branches through page-based API requests and owner UI “load more” controls. It has not yet been validated against a live installation containing more than 100 entries.
- Automatic APK build triggering after a commit. Saving to GitHub is separate from building, publishing, or deployment.

The GitHub connector used by ChatGPT to edit this repository is separate from Dahab AI's own runtime and is not treated as an in-app connection. Do not describe the integration as fully connected or production-ready until the remaining items are implemented and tested.
