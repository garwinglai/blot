-- Add token tracking to campaigns and messages tables
-- This migration adds token usage tracking at the message and campaign level

-- 1. Add token tracking columns to messages table
ALTER TABLE messages 
ADD COLUMN IF NOT EXISTS tokens_prompt INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS tokens_completion INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS tokens_total INTEGER DEFAULT 0;

-- Add index for faster token queries
CREATE INDEX IF NOT EXISTS idx_messages_tokens_total ON messages(tokens_total);
CREATE INDEX IF NOT EXISTS idx_messages_campaign_tokens ON messages(campaign_id, tokens_total);

-- Add comment for documentation
COMMENT ON COLUMN messages.tokens_prompt IS 'Number of input tokens (user message + context)';
COMMENT ON COLUMN messages.tokens_completion IS 'Number of output tokens (AI response)';
COMMENT ON COLUMN messages.tokens_total IS 'Total tokens for this message exchange (prompt + completion)';

-- 2. Add total_tokens to campaigns table
ALTER TABLE campaigns
ADD COLUMN IF NOT EXISTS total_tokens INTEGER DEFAULT 0;

-- Add index for campaign token queries
CREATE INDEX IF NOT EXISTS idx_campaigns_total_tokens ON campaigns(total_tokens);
CREATE INDEX IF NOT EXISTS idx_campaigns_user_tokens ON campaigns(user_id, total_tokens);

-- Add comment for documentation
COMMENT ON COLUMN campaigns.total_tokens IS 'Cumulative total tokens used in this campaign';

-- 3. Update usage_tracking table to better support tier tracking
-- Add subscription_plan column to track which plan was active when usage occurred
ALTER TABLE usage_tracking
ADD COLUMN IF NOT EXISTS subscription_plan TEXT DEFAULT 'free';

-- Add index for plan-based queries
CREATE INDEX IF NOT EXISTS idx_usage_tracking_plan ON usage_tracking(subscription_plan, billing_period_start);

-- Update source_metadata to include plan information (for existing records, set to 'free')
UPDATE usage_tracking
SET subscription_plan = 'free'
WHERE subscription_plan IS NULL;

-- Add comment for documentation
COMMENT ON COLUMN usage_tracking.subscription_plan IS 'Subscription plan active when usage occurred: free, starter, pro, business';

-- 4. Create helper function to get usage by plan tier
CREATE OR REPLACE FUNCTION get_usage_by_plan(
  p_user_id UUID,
  p_billing_period_start TIMESTAMPTZ DEFAULT DATE_TRUNC('month', NOW())
)
RETURNS TABLE (
  plan_name TEXT,
  total_tokens BIGINT,
  usage_count BIGINT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COALESCE(ut.subscription_plan, 'free') as plan_name,
    COALESCE(SUM(ut.token_usage), 0)::BIGINT as total_tokens,
    COUNT(*)::BIGINT as usage_count
  FROM usage_tracking ut
  WHERE ut.user_id = p_user_id
    AND ut.billing_period_start = p_billing_period_start
  GROUP BY ut.subscription_plan
  ORDER BY 
    CASE ut.subscription_plan
      WHEN 'free' THEN 1
      WHEN 'starter' THEN 2
      WHEN 'pro' THEN 3
      WHEN 'business' THEN 4
      ELSE 5
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION get_usage_by_plan(UUID, TIMESTAMPTZ) TO authenticated;

-- Add comment
COMMENT ON FUNCTION get_usage_by_plan(UUID, TIMESTAMPTZ) IS 'Returns usage breakdown by subscription plan for a user in a billing period';

-- 5. Create function to get lifetime total usage for a user
CREATE OR REPLACE FUNCTION get_lifetime_usage(p_user_id UUID)
RETURNS TABLE (
  total_tokens BIGINT,
  total_events BIGINT,
  first_usage_date TIMESTAMPTZ,
  last_usage_date TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COALESCE(SUM(ut.token_usage), 0)::BIGINT as total_tokens,
    COUNT(*)::BIGINT as total_events,
    MIN(ut.created_at) as first_usage_date,
    MAX(ut.created_at) as last_usage_date
  FROM usage_tracking ut
  WHERE ut.user_id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION get_lifetime_usage(UUID) TO authenticated;

-- Add comment
COMMENT ON FUNCTION get_lifetime_usage(UUID) IS 'Returns lifetime total token usage for a user across all billing periods';

-- 6. Note: We're NOT adding lifetime_tokens to user_profiles
-- Instead, use get_lifetime_usage() function to calculate from usage_tracking
-- This avoids redundancy and keeps a single source of truth
-- The function is fast enough for most use cases, and if needed later,
-- we can add a materialized view or denormalized field

