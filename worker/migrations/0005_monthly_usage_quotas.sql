-- Monthly AI message quota accounting. A successful reservation counts one accepted chat request.
CREATE TABLE IF NOT EXISTS user_monthly_usage (
  user_id TEXT NOT NULL,
  month_key TEXT NOT NULL CHECK(length(month_key) = 7),
  requests_used INTEGER NOT NULL DEFAULT 0 CHECK(requests_used >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(user_id, month_key),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_user_monthly_usage_period
  ON user_monthly_usage(month_key, requests_used);
