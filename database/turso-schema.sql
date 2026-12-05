-- Source: worker/migrations/0001_initial_schema.sql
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

-- Source: worker/migrations/0002_self_heal_jobs.sql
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

-- Source: worker/migrations/0003_project_memory_files.sql
CREATE TABLE IF NOT EXISTS project_memory_files (
  project_id TEXT NOT NULL,
  file_name TEXT NOT NULL CHECK(file_name IN ('PROJECT_MEMORY.md','PROGRESS.md','DECISIONS.md','ARCHITECTURE.md','CHANGELOG.md','TODO.md')),
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (project_id, file_name),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_project_memory_updated_at ON project_memory_files(project_id, updated_at DESC);
