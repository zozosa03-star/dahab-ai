-- Store revocable account sessions by one-way hash of an opaque cookie secret.
-- The raw session secret is never persisted in D1.
CREATE TABLE IF NOT EXISTS account_sessions (
  session_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_account_sessions_user
  ON account_sessions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_sessions_expiry
  ON account_sessions(expires_at);
