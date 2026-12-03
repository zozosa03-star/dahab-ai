CREATE TABLE IF NOT EXISTS self_heal_jobs (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'review_required' CHECK(status IN ('review_required', 'approved', 'rejected')),
  summary TEXT NOT NULL CHECK(length(summary) BETWEEN 1 AND 500),
  findings_json TEXT NOT NULL DEFAULT '[]',
  changes_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_self_heal_jobs_created_at ON self_heal_jobs(created_at DESC);
