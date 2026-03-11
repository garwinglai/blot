-- Add daily usage tracking and trial fields for per-user token enforcement
-- This migration supports: daily token caps, trial plan tracking, and usage bar charts

-- 1. Add trial tracking fields to user_profiles
ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS trial_plan TEXT,
ADD COLUMN IF NOT EXISTS trial_started_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;

COMMENT ON COLUMN user_profiles.trial_plan IS 'Which trial was selected: free_trial_week or free_trial_2mo';
COMMENT ON COLUMN user_profiles.trial_started_at IS 'When the trial period started';
COMMENT ON COLUMN user_profiles.trial_ends_at IS 'When the trial auto-converts to the paid plan';

-- 2. Create daily_usage table for per-user daily token tracking
-- Single row per user per day — the enforcement checkpoint for every AI call
CREATE TABLE IF NOT EXISTS daily_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  token_usage INTEGER NOT NULL DEFAULT 0,
  request_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  UNIQUE(user_id, date)
);

-- RLS: users can read their own, service role writes
ALTER TABLE daily_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own daily usage"
ON daily_usage FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Service can insert daily usage"
ON daily_usage FOR INSERT
WITH CHECK (true);

CREATE POLICY "Service can update daily usage"
ON daily_usage FOR UPDATE
USING (true);

-- Indexes for fast lookup
CREATE INDEX IF NOT EXISTS idx_daily_usage_user_date
ON daily_usage(user_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_daily_usage_date
ON daily_usage(date);

-- 3. Atomically increment daily usage and return new total
-- Called from the API route after each AI response
CREATE OR REPLACE FUNCTION increment_daily_usage(
  p_user_id UUID,
  p_tokens INTEGER,
  p_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  daily_total INTEGER,
  daily_requests INTEGER
) AS $$
DECLARE
  result RECORD;
BEGIN
  INSERT INTO daily_usage (user_id, date, token_usage, request_count)
  VALUES (p_user_id, p_date, p_tokens, 1)
  ON CONFLICT (user_id, date)
  DO UPDATE SET
    token_usage = daily_usage.token_usage + p_tokens,
    request_count = daily_usage.request_count + 1,
    updated_at = NOW()
  RETURNING daily_usage.token_usage, daily_usage.request_count INTO result;

  RETURN QUERY SELECT result.token_usage, result.request_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION increment_daily_usage(UUID, INTEGER, DATE) TO authenticated;

-- 4. Get today's usage for a user
CREATE OR REPLACE FUNCTION get_daily_usage(
  p_user_id UUID,
  p_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  token_usage INTEGER,
  request_count INTEGER
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COALESCE(du.token_usage, 0),
    COALESCE(du.request_count, 0)
  FROM daily_usage du
  WHERE du.user_id = p_user_id
    AND du.date = p_date;

  -- If no row found, return zeros
  IF NOT FOUND THEN
    RETURN QUERY SELECT 0::INTEGER, 0::INTEGER;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_daily_usage(UUID, DATE) TO authenticated;

-- 5. Get usage history for the past N days (for the bar chart)
CREATE OR REPLACE FUNCTION get_usage_history(
  p_user_id UUID,
  p_days INTEGER DEFAULT 14
)
RETURNS TABLE (
  date DATE,
  token_usage INTEGER,
  request_count INTEGER
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.date::DATE,
    COALESCE(du.token_usage, 0)::INTEGER,
    COALESCE(du.request_count, 0)::INTEGER
  FROM generate_series(
    CURRENT_DATE - (p_days - 1),
    CURRENT_DATE,
    '1 day'::INTERVAL
  ) AS d(date)
  LEFT JOIN daily_usage du
    ON du.user_id = p_user_id
    AND du.date = d.date::DATE
  ORDER BY d.date ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION get_usage_history(UUID, INTEGER) TO authenticated;

-- 6. Documentation
COMMENT ON TABLE daily_usage IS 'Per-user daily token consumption — used for cap enforcement and usage charts';
