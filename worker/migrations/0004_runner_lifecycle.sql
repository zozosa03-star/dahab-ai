ALTER TABLE generation_jobs ADD COLUMN runner_lease_expires_at TEXT;
ALTER TABLE generation_jobs ADD COLUMN runner_heartbeat_at TEXT;
ALTER TABLE generation_jobs ADD COLUMN result_summary TEXT;
ALTER TABLE generation_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
