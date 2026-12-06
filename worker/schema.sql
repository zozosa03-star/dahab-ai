PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 100),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects(updated_at DESC);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('image', 'video', 'audio', 'chat', 'code')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  prompt TEXT NOT NULL,
  provider TEXT,
  provider_job_id TEXT,
  result_key TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_generation_jobs_created_at ON generation_jobs(created_at DESC);

CREATE TABLE IF NOT EXISTS stored_assets (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  object_key TEXT NOT NULL UNIQUE,
  media_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_stored_assets_project_id ON stored_assets(project_id);

-- Owner-only advertisement drafts. There is intentionally no public read or publish route.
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


-- Owner operation plans and audit metadata. Never store provider credentials here.
CREATE TABLE IF NOT EXISTS owner_operations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('cloudflare_dns_change', 'deploy_site', 'domain_purchase', 'domain_renewal', 'delete_resource', 'publish_public', 'inspect_resource')),
  provider TEXT NOT NULL,
  summary TEXT NOT NULL CHECK(length(summary) BETWEEN 1 AND 500),
  status TEXT NOT NULL CHECK(status IN ('planned', 'awaiting_approval', 'approved', 'cancelled')),
  approval_required INTEGER NOT NULL DEFAULT 1 CHECK(approval_required IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_owner_operations_created_at ON owner_operations(created_at DESC);

CREATE TABLE IF NOT EXISTS owner_audit_log (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_owner_audit_log_created_at ON owner_audit_log(created_at DESC);
