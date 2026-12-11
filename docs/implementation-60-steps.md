# Dahab AI — 60-step implementation ledger

This ledger tracks implementation evidence on the preview branch only. A step is complete only when code exists and its applicable automated or live check passes. Documentation alone does not complete a feature. No production deployment is authorized by this ledger.

## 1. Product intake and planning
- [x] 01. Define the owner-only Dahab AI scope and free-first constraint.
- [x] 02. Accept a natural-language project brief.
- [x] 03. Provide automatic platform selection.
- [x] 04. Provide explicit web, full-stack, Android, game, and API targets.
- [x] 05. Bound prompt size and reject unsupported targets.
- [x] 06. Convert a short brief into an editable requirements specification, retain it locally across reloads, and include owner edits in subsequent generation requests (verified by Worker tests and frontend build).

## 2. Project generation
- [x] 07. Generate structured multi-file project output.
- [x] 08. Include platform-specific generation guidance.
- [x] 09. Validate generated JSON and required file structure.
- [x] 10. Reject unsafe and traversal file paths.
- [x] 11. Reject duplicate file paths.
- [x] 12. Enforce per-file, file-count, and total-output limits.

## 3. Project workspace
- [x] 13. Provide a persistent BrowserPod project file tree backed by the validated manifest and restored when the local workspace starts.
- [x] 14. Provide a text-file editor with a 1 MB limit, explicit save, dirty-state warning before switching files, and manifest byte updates.
- [x] 15. Import and export Dahab project bundles.
- [x] 16. Validate bundle paths, counts, and content before import.
- [x] 17. Support bounded binary assets in project bundles.
- [ ] 18. Open generated projects directly in an editable workspace without manual bundle steps.

## 4. Real execution environment
- [ ] 19. Provision an isolated execution runner.
- [ ] 20. Authenticate runner-to-Worker requests.
- [ ] 21. Implement job claim and lease handling.
- [ ] 22. Implement runner heartbeat and timeout recovery.
- [ ] 23. Stream execution output and exit status to the workspace.
- [ ] 24. Cancel running jobs safely and clean temporary workspaces.

## 5. Run, test, and repair
- [ ] 25. Detect each project's package/build/test commands.
- [ ] 26. Install dependencies in an isolated environment.
- [ ] 27. Run the project and expose a live preview.
- [ ] 28. Run generated unit and integration tests.
- [ ] 29. Feed actual error output into an automatic repair cycle.
- [ ] 30. Re-run tests and report verified results, not model claims.

## 6. GitHub integration
- [x] 31. Verify GitHub App identity server-side.
- [x] 32. List authorized GitHub App installations.
- [x] 33. List repositories and branches through installation-scoped access.
- [x] 34. Validate project files before GitHub writes.
- [x] 35. Require explicit confirmation before committing project files.
- [x] 36. Read back and verify the created commit and branch reference.

## 7. Android build pipeline
- [x] 37. Build the current Capacitor Android package in CI.
- [x] 38. Verify packaged Android permissions.
- [x] 39. Collect APK output and publish a temporary CI artifact.
- [x] 40. Support selecting Capacitor, Gradle, or Flutter build inputs.
- [ ] 41. Sign release APKs with a protected owner keystore and verify the signature.
- [ ] 42. Install and smoke-test the release APK on a real Android device.

## 8. Website and domain deployment
- [ ] 43. Detect the generated website framework and build output.
- [ ] 44. Create or select a Cloudflare Pages project with owner approval.
- [ ] 45. Deploy a preview build and verify its URL.
- [ ] 46. List authorized Cloudflare zones and DNS records.
- [ ] 47. Add or update DNS records only after explicit confirmation.
- [ ] 48. Verify HTTPS, routing, and the deployed website end to end.

## 9. Voice and media
- [ ] 49. Verify repeated Arabic speech recognition sessions on Android.
- [ ] 50. Verify Arabic text-to-speech playback and interruption handling.
- [ ] 51. Connect a free image-generation provider and validate real image output.
- [ ] 52. Connect a real video-rendering pipeline with scene composition.
- [ ] 53. Render and export a final MP4 up to 600 seconds when resources permit.
- [ ] 54. Verify audio, captions, storage, and downloadable media artifacts.

## 10. Security, operations, and release
- [x] 55. Protect owner APIs with server-side session authentication.
- [x] 56. Keep provider credentials and signing material out of frontend code and repository files.
- [x] 57. Record owner operations and require approval for sensitive actions.
- [ ] 58. Add runner, build, media, and deployment audit events with traceable IDs.
- [ ] 59. Add backups, retention rules, and recovery checks for project assets.
- [ ] 60. Complete an end-to-end acceptance run: idea → code → execute → test → APK/site deploy.

## Current verification boundary
- Verified before this ledger update: Worker tests, frontend build, bundle-import tests, Android debug APK build, packaged-permission checks, and a temporary APK artifact on the preview branch.
- The current change to the Android workflow adds project-path-aware permission checks and protected release signing. It remains pending until the new CI run completes.
- BrowserPod is a local browser runtime, not the isolated cloud runner in steps 19–24.
- The video studio currently exports a storyboard; it does not yet render an MP4.
- No production deployment, release APK signing, or domain change is performed automatically.
