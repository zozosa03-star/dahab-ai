-- Anonymous chat quota. Store only a one-way hash of the connecting IP, never the raw address.
CREATE TABLE IF NOT EXISTS guest_usage (
  ip_hash TEXT NOT NULL,
  usage_date TEXT NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK(request_count BETWEEN 0 AND 20),
  PRIMARY KEY (ip_hash, usage_date)
);
CREATE INDEX IF NOT EXISTS idx_guest_usage_date ON guest_usage(usage_date);
