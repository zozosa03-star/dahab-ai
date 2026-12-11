-- Monthly symbolic plans and owner-managed subscription entitlements.
-- This records verified offline grants; it does not collect payments.
CREATE TABLE IF NOT EXISTS user_subscriptions (
  user_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL CHECK(plan_id IN ('free','start','plus','business')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled','expired')),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  granted_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(granted_by) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_expiry
  ON user_subscriptions(status,expires_at);

CREATE TABLE IF NOT EXISTS subscription_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL CHECK(plan_id IN ('free','start','plus','business')),
  action TEXT NOT NULL CHECK(action IN ('manual_grant','cancel','expire','adjust')),
  actor_user_id TEXT NOT NULL,
  note TEXT NOT NULL,
  starts_at TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY(actor_user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_user_created
  ON subscription_events(user_id,created_at DESC);
