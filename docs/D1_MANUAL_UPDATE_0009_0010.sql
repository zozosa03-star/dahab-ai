-- Run once in the Cloudflare D1 console for database dahab-ai-db,
-- AFTER migrations 0001 through 0008 have already been applied.
-- This file combines the existing 0009 and 0010 migrations for convenience.
-- Do not run it twice: migration 0009 uses ALTER TABLE.

ALTER TABLE user_monthly_usage
  ADD COLUMN creation_credits_used INTEGER NOT NULL DEFAULT 0
  CHECK(creation_credits_used >= 0);

CREATE TABLE IF NOT EXISTS user_complaints (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','in_progress','resolved')),
  admin_reply TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_user_complaints_created ON user_complaints(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_complaints_user ON user_complaints(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS broadcast_messages (
  id TEXT PRIMARY KEY,
  created_by TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS user_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  broadcast_id TEXT NOT NULL REFERENCES broadcast_messages(id) ON DELETE CASCADE,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK(is_read IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(user_id, broadcast_id)
);
CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON user_notifications(user_id, created_at DESC);
