-- Rename quantity column to token_usage in usage_tracking table
-- This makes the column name more descriptive and consistent with other token tracking columns

-- 1. Rename the column
ALTER TABLE usage_tracking 
RENAME COLUMN quantity TO token_usage;

-- 2. Update the unique constraint to use the new column name
ALTER TABLE usage_tracking
DROP CONSTRAINT IF EXISTS usage_tracking_user_id_event_type_created_at_quantity_key;

ALTER TABLE usage_tracking
ADD CONSTRAINT usage_tracking_user_id_event_type_created_at_token_usage_key 
UNIQUE(user_id, event_type, created_at, token_usage);

-- 3. Update the comment
COMMENT ON COLUMN usage_tracking.token_usage IS 'Number of tokens consumed in this event';

-- 4. Update the get_usage_by_plan function to use token_usage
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

-- 5. Update the get_lifetime_usage function to use token_usage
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

-- 6. Update the get_current_period_usage function to use token_usage
CREATE OR REPLACE FUNCTION get_current_period_usage(p_user_id UUID)
RETURNS TABLE (
  total_tokens BIGINT,
  billing_period_start TIMESTAMPTZ,
  billing_period_end TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COALESCE(SUM(token_usage), 0)::BIGINT as total_tokens,
    DATE_TRUNC('month', NOW())::TIMESTAMPTZ as billing_period_start,
    (DATE_TRUNC('month', NOW()) + INTERVAL '1 month')::TIMESTAMPTZ as billing_period_end
  FROM usage_tracking
  WHERE user_id = p_user_id
    AND created_at >= DATE_TRUNC('month', NOW())
    AND created_at < DATE_TRUNC('month', NOW()) + INTERVAL '1 month';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

