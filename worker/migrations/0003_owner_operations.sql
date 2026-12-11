-- Owner operation plans and audit metadata. Provider secrets are never stored in D1.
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
