# Dahab AI core account and media requirements

## Account entry
- Supported sign-in methods: Google OpenID Connect, or email plus a password chosen by the user.
- Do not add phone-number, SMS, social-network, or administrator-password login.
- Visitors may use chat only. Account creation is required for account-level features.
- Passwords are never stored or logged in plaintext. Password authentication uses salted PBKDF2-HMAC-SHA-256 hashes.
- Google identity is verified by Google. A Google identity may be linked to an existing password account only when Google confirms the same email address.
- Only the configured, verified owner identity may receive owner privileges. Registration never grants owner privileges.
- Email/password accounts remain normal users until an email-verification flow is implemented; they must never be promoted to owner by matching an unverified email.
- Sessions must be revocable, time-limited, and stored securely by the client.

## Core creation capabilities
Dahab AI's primary chat experience must support:
- Arabic and multilingual conversation.
- Code generation, programming, debugging, and project creation.
- Website, Android application, store, and bot project generation.
- Working with user-authorized connected repositories and services.
- Image generation.
- **Video creation as a first-class core capability**, not a future add-on:
  - Text-to-video and image-to-video prompts.
  - Target duration up to 10 minutes (600 seconds), subject to the connected engine's actual limits.
  - User-selectable aspect ratio and quality when supported by the engine.
  - Job progress, cancellation where supported, preview, and export/download.
  - Clear reporting when a video engine is unavailable; never show a fake completed video or claim generation succeeded without a real output.
- Voice conversation and text-to-speech/speech-to-text.

## Delivery rule
A capability is not considered implemented merely because it appears in the UI or this requirements document. Each capability needs a real connected engine, end-to-end tests, and truthful status reporting. No paid provider, subscription, or billable infrastructure may be activated without the project owner's explicit approval.
