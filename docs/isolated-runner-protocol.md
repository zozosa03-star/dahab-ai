# Isolated code runner protocol

## Purpose

This document defines the minimum contract for connecting a real isolated build runner to the existing owner-only Cloudflare Worker queue. It is a design contract, not an active runner integration. No runner URL, token, container, or paid compute resource is provisioned by this document.

## Current behavior (verified in source)

- `POST /api/code/jobs` validates the owner session and inserts a `generation_jobs` row with `kind='code'` and `status='queued'`.
- `GET /api/code/jobs` and `GET /api/code/jobs/:id` expose job metadata to the owner.
- The legacy `POST /api/code` calls Workers AI to generate text and explicitly returns `executed: false`.
- `RUNNER_URL` and `RUNNER_TOKEN` are currently only used as configuration-presence indicators. They do not prove that a runner exists or can execute jobs.
- The Worker implements runner-only `claim`, `heartbeat`, and `complete` endpoints with a separate `RUNNER_TOKEN`, a 90-second lease, bounded payloads, and an audit event on terminal completion.
- Expired jobs can be reclaimed, but are marked failed after three attempts to prevent infinite retry loops.
- The owner can cancel a queued job immediately or request cooperative cancellation of a running job. The next runner heartbeat returns `cancelRequested: true`; the runner must stop the process, clean its temporary workspace, and acknowledge with terminal status `cancelled`. A success callback after a cancellation request is rejected.
- These endpoints are not evidence that an external runner process has been provisioned or connected.

## Required runner lifecycle

1. Worker creates a queued job and returns its opaque UUID.
2. Runner authenticates using a dedicated secret held only by the runner and Worker.
3. Runner claims exactly one queued job. Claiming must be atomic so two workers cannot receive the same job.
4. Worker changes status to `running`, sets a lease expiry, and records a heartbeat.
5. Runner receives only the job UUID, prompt, and explicitly approved build profile. It must not receive owner session secrets, Cloudflare credentials, GitHub credentials, or arbitrary Worker environment variables.
6. Runner executes in a disposable, non-root sandbox with CPU, memory, wall-clock, disk, process-count, and output-size limits.
7. Runner reports `succeeded` or `failed` with bounded, validated metadata. Build artifacts are uploaded through a separate scoped artifact flow; never accept arbitrary public URLs as trusted artifacts.
8. Expired leases return to a recoverable state or fail safely. A job must never remain `running` forever.
9. Worker records an audit event and exposes the final state to the owner.

## Security requirements

- Use a separate high-entropy `RUNNER_TOKEN`; never reuse `SESSION_SECRET`, Cloudflare tokens, or GitHub credentials.
- Compare secrets in constant time and reject missing configuration.
- Runner endpoints must not use browser CORS and must not accept owner bearer tokens as runner authentication.
- Rate-limit claims and callbacks; enforce request body limits and strict schemas. Read runner JSON bodies with a streaming 4 KiB cap before parsing; return 413 for oversized requests.
- Do not let the runner choose arbitrary callback URLs, container images, shell flags, host mounts, or environment variables.
- Block cloud metadata endpoints, loopback, private networks, and access to the Worker control plane from build sandboxes.
- No network egress by default. Any package download access must use a narrow allowlist and explicit build profile.
- Never execute generated code inside the Cloudflare Worker itself.
- Require explicit owner approval before publishing, changing DNS, buying/renewing domains, deleting resources, or incurring any cost.
- Store only artifact identifiers and bounded logs in D1; redact secrets and cap log length.

## API shape to implement

These internal endpoints are implemented in the development branch; they become live only after the Worker code and migration `0004_runner_lifecycle.sql` are deployed:

- `POST /internal/runner/claim`: runner-authenticated atomic claim; returns one job or `204` when empty.
- `POST /internal/runner/jobs/:id/heartbeat`: runner-authenticated lease extension for a currently running job; response includes `cancelRequested`.
- `POST /internal/runner/jobs/:id/complete`: runner-authenticated terminal update with `succeeded|failed|cancelled` and bounded summary. A cancellation request can only finish as `cancelled`; a late success is rejected.
- Owner APIs remain under `/api/code/jobs`; they must never expose runner credentials or internal network addresses.

## Free-first deployment gate

Do not deploy a runner on a paid VM or enable a paid build service without the owner's explicit approval. Prefer a local BrowserPod build where supported. Android SDK/Gradle and native toolchains may not work in WebAssembly; report unsupported builds honestly instead of claiming an APK was produced. If free compute quota is exhausted, pause and wait rather than switching to a paid provider.

## Release checklist

- [x] Implement and unit-test authenticated claim, lease, heartbeat, and terminal callback. [ ] Verify atomic claim and lease recovery against a real D1 database.
- [ ] Add runner-only `RUNNER_TOKEN` secret to Cloudflare without exposing it in the browser or logs.
- [ ] Provision a real runner in a disposable sandbox with no production credentials.
- [ ] Add adversarial tests for replay, duplicate claims, oversized payloads, invalid artifact IDs, and unauthorized callbacks.
- [ ] Verify artifacts by content hash and MIME/size limits.
- [ ] Test a complete sample build and retrieve its artifact from the owner's Android browser.
- [ ] Confirm free-tier limits and costs before enabling any hosted runner.
- [ ] Keep execution disabled until every preceding security and operational check passes.
