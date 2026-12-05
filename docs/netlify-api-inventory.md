# Dahab AI — API migration inventory

This inventory is based on the current `feature/netlify-migration` source at the time of writing. It is a migration reference, not a claim that the Netlify API is implemented.

## Current frontend contract

The React app still calls the Cloudflare Worker at `https://dahab-ai-api.zozosa03.workers.dev`. Do not change `API_BASE` until every required Netlify route is implemented and tested.

The browser stores the current owner bearer token in `sessionStorage` under `dahab_owner_session`. The current Worker issues a 12-hour HMAC-signed token after checking `OWNER_PASSWORD`; verification depends on `SESSION_SECRET` (at least 32 characters). CORS is restricted to the exact configured `APP_ORIGIN`.

## Routes currently present in the Worker

| Route | Method | Purpose / dependency |
|---|---|---|
| `/api/health` | GET | Reports database, password/session and Workers AI configuration |
| `/api/login` | POST | Checks owner password and issues a 12-hour signed bearer token |
| `/api/me` | GET | Confirms the bearer session |
| `/api/projects` | GET | Lists up to 100 projects; database required |
| `/api/projects` | POST | Creates a project; database required |
| `/api/projects/:id` | DELETE | Deletes a project; database required |
| `/api/projects/:id/memory` | GET | Creates/returns the six standard memory files; database required |
| `/api/projects/:id/memory/:file` | PUT | Saves one of the six allow-listed memory files; database required |
| `/api/chat` | POST | Uses Workers AI; optionally loads project context and persists memory updates |
| `/api/code` | POST | Uses the current code-generation path; inspect full runner/provider requirements before migration |
| `/api/code/jobs` | GET, POST | Reads/queues code-generation jobs; database required |
| `/api/code/jobs/:id` | GET | Reads one code-generation job; database required |
| `/api/self-heal/plan` | POST | Uses Workers AI to produce a constrained review-only repair plan |
| `/api/self-heal/jobs` | GET, POST | Lists/saves review-required repair plans; database required |
| `/api/self-heal/jobs/:id` | GET | Reads one repair plan; database required |

The frontend currently calls `/api/me`, `/api/chat`, `/api/code`, `/api/self-heal/plan`, `/api/self-heal/jobs`, and `/api/projects`. The separate ProjectMemory component must also be kept compatible with the memory routes.

## Existing data model

The current SQL migrations define:

- `projects`: project identity, title, description and timestamps.
- `generation_jobs`: queued/running/succeeded/failed/cancelled generation work.
- `stored_assets`: metadata for stored media objects.
- `self_heal_jobs`: review-required repair plans, findings and proposed changes.
- `project_memory_files`: exactly six allow-listed Markdown files per project, with cascading deletion.

The `stored_assets` table exists in the schema, but this inventory does not establish that a complete upload/download API currently uses it.

## Netlify migration constraints discovered

1. The Netlify project is currently protected by team SSO. Netlify Functions can receive the verified `context.user` for eligible private/team-login requests, but the code must handle `context.user` being undefined (for example during local development). A future owner-only API must also enforce that the authenticated Netlify identity is the owner, not merely any team member.
2. The connected Netlify team is currently on its Free plan. Do not provision Netlify Database or enable paid resources without explicit owner approval.
3. Netlify Blobs is object/key-value storage, not a transactional relational database. Its documented last-write-wins behavior makes it unsuitable as a drop-in replacement for project/job tables or read-modify-write workflows. Do not store counters, balances, or concurrent mutable records there.
4. The current chat and repair planner use a Cloudflare Workers AI binding (`env.AI.run`). Netlify Functions do not automatically provide that binding. A replacement model provider and its secret must be selected and configured server-side before these routes can be considered operational.
5. The code-generation queue advertises an isolated runner using `RUNNER_URL` and `RUNNER_TOKEN`. Preserve the isolation boundary; do not execute generated code inside a normal API function.

## Safe implementation order

1. Select an approved persistence provider and verify its plan, region, backup/export options and concurrency guarantees.
2. Define owner authentication using the verified Netlify identity plus an explicit owner allow-list; do not trust client-supplied identity headers.
3. Port and test project CRUD and the six memory files.
4. Port repair-plan persistence and code-job persistence.
5. Select and test the AI provider for chat and repair planning; separately verify the isolated code runner.
6. Add route-level authorization, payload limits, error handling and integration tests.
7. Only after all routes pass, switch the frontend API base to same-origin Netlify routes and run a protected Deploy Preview regression test.

## Current validation status

- A Cloudflare Pages branch preview was reported successful for commit `872cad7`. This validates that Cloudflare's preview build completed; it is **not** a Netlify deployment and does not validate the Netlify Functions migration.
- The Netlify project exists and remains protected by team SSO, but no deployment or Git repository connection has been confirmed.
- The current frontend API base remains on the existing Cloudflare Worker.
- No database, AI provider, secret, paid resource, or production setting was changed.
