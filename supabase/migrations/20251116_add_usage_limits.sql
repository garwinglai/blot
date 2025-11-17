-- Add usage limits to subscription plans
-- This migration adds monthly token limits to user_profiles and subscriptions tables
-- and creates helper functions to manage plan limits

-- 1. Add usage limits to user_profiles (denormalized for quick access)
ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS monthly_token_limit INTEGER DEFAULT 1000;

-- 2. Add usage limit to subscriptions table
ALTER TABLE subscriptions
ADD COLUMN IF NOT EXISTS monthly_token_limit INTEGER;

-- 3. Create function to get plan limits
CREATE OR REPLACE FUNCTION get_plan_token_limit(plan_name TEXT)
RETURNS INTEGER AS $$
BEGIN
  RETURN CASE plan_name
    WHEN 'free' THEN 1000
    WHEN 'starter' THEN 10000
    WHEN 'pro' THEN 50000
    WHEN 'business' THEN 200000
    ELSE 1000
  END;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 4. Function to auto-update user token limit when plan changes
CREATE OR REPLACE FUNCTION update_user_token_limit()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update if subscription_plan is being changed
  IF TG_OP = 'UPDATE' AND OLD.subscription_plan IS DISTINCT FROM NEW.subscription_plan THEN
    NEW.monthly_token_limit := get_plan_token_limit(NEW.subscription_plan);
  ELSIF TG_OP = 'INSERT' THEN
    NEW.monthly_token_limit := get_plan_token_limit(COALESCE(NEW.subscription_plan, 'free'));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. Trigger to auto-update limits when plan changes (UPDATE)
DROP TRIGGER IF EXISTS trigger_update_token_limit ON user_profiles;
CREATE TRIGGER trigger_update_token_limit
BEFORE UPDATE OF subscription_plan ON user_profiles
FOR EACH ROW
EXECUTE FUNCTION update_user_token_limit();

-- 6. Trigger to auto-update limits on INSERT
DROP TRIGGER IF EXISTS trigger_update_token_limit_insert ON user_profiles;
CREATE TRIGGER trigger_update_token_limit_insert
BEFORE INSERT ON user_profiles
FOR EACH ROW
EXECUTE FUNCTION update_user_token_limit();

-- 7. Update existing free users to have correct limit
UPDATE user_profiles
SET monthly_token_limit = 1000
WHERE (subscription_plan = 'free' OR subscription_plan IS NULL)
  AND (monthly_token_limit IS NULL OR monthly_token_limit != 1000);

-- 8. Update existing subscriptions to have limits based on plan_name
UPDATE subscriptions
SET monthly_token_limit = get_plan_token_limit(plan_name)
WHERE monthly_token_limit IS NULL;

-- 9. Add comments for documentation
COMMENT ON COLUMN user_profiles.monthly_token_limit IS 'Monthly token limit based on subscription plan (denormalized for quick access)';
COMMENT ON COLUMN subscriptions.monthly_token_limit IS 'Monthly token limit for this subscription tier';
COMMENT ON FUNCTION get_plan_token_limit(TEXT) IS 'Returns the token limit for a given plan name: free=1000, starter=10000, pro=50000, business=200000';

