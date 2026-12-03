CREATE TABLE IF NOT EXISTS project_memory_files (
  project_id TEXT NOT NULL,
  file_name TEXT NOT NULL CHECK(file_name IN ('PROJECT_MEMORY.md','PROGRESS.md','DECISIONS.md','ARCHITECTURE.md','CHANGELOG.md','TODO.md')),
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (project_id, file_name),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_project_memory_updated_at ON project_memory_files(project_id, updated_at DESC);
