CREATE TABLE IF NOT EXISTS ad_drafts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100),
  content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 5000),
  target_url TEXT NOT NULL DEFAULT '',
  placement TEXT NOT NULL CHECK(placement IN ('banner', 'text', 'image', 'video', 'gif')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status = 'draft'),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_ad_drafts_updated_at ON ad_drafts(updated_at DESC);
