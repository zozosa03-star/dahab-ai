ALTER TABLE generation_jobs ADD COLUMN cancel_requested_at TEXT;
CREATE INDEX IF NOT EXISTS idx_generation_jobs_runner_claim
  ON generation_jobs(kind, status, created_at, runner_lease_expires_at);
