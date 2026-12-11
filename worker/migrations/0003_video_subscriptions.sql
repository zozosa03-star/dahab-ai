-- Annual paid access to the AI video studio.
CREATE TABLE IF NOT EXISTS video_payment_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'sham_cash',
  receiver_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount > 0),
  currency TEXT NOT NULL DEFAULT 'SYP',
  sender_reference TEXT NOT NULL,
  sender_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_video_payment_user_status
  ON video_payment_requests(user_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS video_subscriptions (
  user_id TEXT PRIMARY KEY,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  payment_request_id TEXT NOT NULL UNIQUE,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(payment_request_id) REFERENCES video_payment_requests(id)
);
