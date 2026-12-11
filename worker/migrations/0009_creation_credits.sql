-- Separate monthly creation credits from chat message quotas.
-- One generated image consumes 1 credit; the current 60-second video uses 6 images/credits.
ALTER TABLE user_monthly_usage
  ADD COLUMN creation_credits_used INTEGER NOT NULL DEFAULT 0 CHECK(creation_credits_used >= 0);
