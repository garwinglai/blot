-- Phase 3D: Email notification preferences + cron capacity tracker

-- Email preferences on business_profiles (JSONB, all categories default on)
ALTER TABLE business_profiles
ADD COLUMN IF NOT EXISTS email_preferences JSONB
DEFAULT '{"account_issues":true,"ad_rejections":true,"performance_alerts":true,"action_recommendations":true}';

-- Cron capacity metrics
CREATE TABLE cron_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_date DATE NOT NULL,
  users_processed INT NOT NULL DEFAULT 0,
  total_duration_ms INT NOT NULL DEFAULT 0,
  avg_per_user_ms INT NOT NULL DEFAULT 0,
  estimated_max_users INT NOT NULL DEFAULT 0,
  at_capacity_pct INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE cron_metrics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cron_metrics_service_insert" ON cron_metrics FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "cron_metrics_service_select" ON cron_metrics FOR SELECT TO service_role USING (true);
