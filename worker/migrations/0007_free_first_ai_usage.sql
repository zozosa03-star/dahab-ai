-- Global daily ceiling shared by chat, code generation, and project generation.
-- Store only aggregate counts; no prompts, user identifiers, or provider credentials.
CREATE TABLE IF NOT EXISTS ai_daily_usage (
  usage_date TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0)
);
