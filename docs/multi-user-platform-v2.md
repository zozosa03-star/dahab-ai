# Dahab AI — Multi-user platform rebuild (v2)

## Product definition

Dahab AI is a public, multi-user AI platform, not a private owner-only workspace.
Every person gets an independent account, conversations, files, projects, and
memory. The owner has a separate protected role and administration area. The
product experience should be familiar to users of modern AI chat products,
without copying proprietary branding or claiming feature parity before it exists.

## Rebuild approach

- Build the replacement in an isolated branch; do not overwrite `main` or the
  existing preview while the new platform is incomplete.
- Preserve existing D1 data and Cloudflare secrets. Migrations are additive.
- Switch the UI and API only after each milestone builds, passes tests, and is
  verified against a preview deployment.
- Keep provider credentials server-side. Never put secrets in Vite/client code.
- Prefer free/open-source components and explicitly disclose any usage-based
  provider cost before enabling it.

## Core product areas

1. Accounts: public sign-up, sign-in, secure sessions, sign-out, account status.
2. Chat: conversation list, new/rename/archive/delete, durable messages, streaming
   responses when supported, retry and stop controls.
3. Personal context: per-user memory summary and settings; no cross-user reads.
4. Files: upload metadata and private object storage with ownership checks.
5. Voice: speech input/output and live voice as a separate capability milestone.
6. Creation tools: image, code/workspace, and video studio with real job states.
7. Owner console: user moderation, usage visibility, provider configuration status,
   feature flags, and audit history. Owner endpoints must enforce role server-side.

## Data isolation

- `users` is the account boundary.
- Every conversation, message, memory record, setting, project, and asset must be
  scoped to the authenticated `user_id`.
- Never trust a client-supplied user ID. Derive identity from a verified session.
- Owner access is explicit and audited; it is not the default role.
- Suspended accounts cannot use generation or read private workspace data.

## Migration 0002

Adds users, conversations, messages, memory, and settings tables and adds a nullable
`projects.user_id` column. Existing project rows are intentionally preserved and
remain unassigned until a reviewed owner-data migration is designed. This migration
is not applied to the live D1 database by this commit.

## Milestones

- M0 — isolated branch and architecture/data model.
- M1 — account registration/login/session and server-side role enforcement.
- M2 — per-user conversation and message APIs, persisted chat history.
- M3 — chat UI connected to those APIs; remove owner-only login from public flow.
- M4 — projects/files/memory ownership and private storage.
- M5 — voice, image, code execution workspace, and actual video-generation pipeline.
- M6 — owner console, audit trail, rate limits, abuse protection, and deployment checks.

## Video honesty

The existing browser storyboard exporter is a local prototype, not an AI video
generation engine. The final video workflow must distinguish storyboard creation,
image/clip generation, Arabic narration, captions, and final rendering. Do not
show a job as completed until a real provider/runner returns a finished asset.
