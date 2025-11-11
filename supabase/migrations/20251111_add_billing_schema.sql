-- Add billing and subscription support
-- This migration adds Stripe integration fields and subscription tracking

-- 1. Add Stripe fields to user_profiles table
ALTER TABLE user_profiles 
ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT UNIQUE,
ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
ADD COLUMN IF NOT EXISTS subscription_status TEXT DEFAULT 'free',
ADD COLUMN IF NOT EXISTS subscription_plan TEXT DEFAULT 'free';

-- Create index for faster Stripe customer lookups
CREATE INDEX IF NOT EXISTS idx_user_profiles_stripe_customer ON user_profiles(stripe_customer_id);

-- 2. Create subscriptions table to track subscription history and details
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  
  -- Stripe IDs
  stripe_subscription_id TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT NOT NULL,
  stripe_price_id TEXT NOT NULL,
  
  -- Subscription details
  plan_name TEXT NOT NULL, -- 'free', 'pro'
  status TEXT NOT NULL, -- 'active', 'canceled', 'past_due', 'incomplete'
  
  -- Pricing
  base_price DECIMAL(10,2) NOT NULL, -- 28.00 for Pro
  currency TEXT DEFAULT 'usd',
  
  -- Billing period
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  
  -- Cancellation
  cancel_at_period_end BOOLEAN DEFAULT FALSE,
  canceled_at TIMESTAMPTZ,
  
  -- Metadata
  metadata JSONB,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  
  UNIQUE(user_id, stripe_subscription_id)
);

-- Enable Row Level Security on subscriptions
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- Create policies for subscriptions
CREATE POLICY "Users can view their own subscriptions" 
ON subscriptions FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own subscriptions" 
ON subscriptions FOR INSERT 
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own subscriptions" 
ON subscriptions FOR UPDATE 
USING (auth.uid() = user_id);

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_sub_id ON subscriptions(stripe_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);

-- 3. Create usage_tracking table for wabi_sabi tokens
-- This will store usage events for billing metering
CREATE TABLE IF NOT EXISTS usage_tracking (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  
  -- Usage details
  event_type TEXT NOT NULL, -- 'wabi_sabi' (AI token consumption)
  quantity INTEGER NOT NULL, -- Number of tokens consumed
  
  -- Source tracking
  source TEXT, -- 'openai', 'claude', 'gemini', 'sora', etc.
  source_metadata JSONB, -- Additional context (model used, feature, etc.)
  
  -- Billing period
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end TIMESTAMPTZ NOT NULL,
  
  -- Stripe metering (for future integration)
  stripe_meter_event_id TEXT,
  synced_to_stripe BOOLEAN DEFAULT FALSE,
  synced_at TIMESTAMPTZ,
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Prevent duplicate events
  UNIQUE(user_id, event_type, created_at, quantity)
);

-- Enable Row Level Security on usage_tracking
ALTER TABLE usage_tracking ENABLE ROW LEVEL SECURITY;

-- Create policies for usage_tracking
CREATE POLICY "Users can view their own usage" 
ON usage_tracking FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Service can insert usage events" 
ON usage_tracking FOR INSERT 
WITH CHECK (true); -- Allow service role to insert

-- Add indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_usage_tracking_user_id ON usage_tracking(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_tracking_billing_period ON usage_tracking(billing_period_start, billing_period_end);
CREATE INDEX IF NOT EXISTS idx_usage_tracking_created_at ON usage_tracking(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_tracking_synced ON usage_tracking(synced_to_stripe);

-- 4. Create function to get current billing period usage
CREATE OR REPLACE FUNCTION get_current_period_usage(p_user_id UUID)
RETURNS TABLE (
  total_tokens BIGINT,
  billing_period_start TIMESTAMPTZ,
  billing_period_end TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    COALESCE(SUM(quantity), 0)::BIGINT as total_tokens,
    DATE_TRUNC('month', NOW())::TIMESTAMPTZ as billing_period_start,
    (DATE_TRUNC('month', NOW()) + INTERVAL '1 month')::TIMESTAMPTZ as billing_period_end
  FROM usage_tracking
  WHERE user_id = p_user_id
    AND created_at >= DATE_TRUNC('month', NOW())
    AND created_at < DATE_TRUNC('month', NOW()) + INTERVAL '1 month';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_current_period_usage(UUID) TO authenticated;

-- 5. Create updated_at trigger function if not exists
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Add updated_at triggers (drop first to avoid duplicates)
DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON subscriptions;
CREATE TRIGGER update_subscriptions_updated_at 
BEFORE UPDATE ON subscriptions
FOR EACH ROW 
EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_profiles_updated_at ON user_profiles;
CREATE TRIGGER update_user_profiles_updated_at 
BEFORE UPDATE ON user_profiles
FOR EACH ROW 
EXECUTE FUNCTION update_updated_at_column();

-- 6. Add comments for documentation
COMMENT ON TABLE subscriptions IS 'Tracks user subscription plans and Stripe integration';
COMMENT ON TABLE usage_tracking IS 'Tracks wabi_sabi token consumption for usage-based billing';
COMMENT ON COLUMN user_profiles.stripe_customer_id IS 'Stripe Customer ID for billing';
COMMENT ON COLUMN user_profiles.stripe_subscription_id IS 'Current active Stripe Subscription ID';
COMMENT ON COLUMN user_profiles.subscription_status IS 'Current subscription status: free, active, canceled, past_due';
COMMENT ON COLUMN user_profiles.subscription_plan IS 'Current plan: free, pro';

