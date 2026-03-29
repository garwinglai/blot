-- Computed scoring results (6 signals + composite health per campaign)
CREATE TABLE campaign_health_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL,
  computed_at TIMESTAMPTZ DEFAULT NOW(),
  break_even_signal JSONB DEFAULT '{}'::jsonb,
  benchmark_signal JSONB DEFAULT '{}'::jsonb,
  trajectory_signal JSONB DEFAULT '{}'::jsonb,
  funnel_signal JSONB DEFAULT '{}'::jsonb,
  segment_signal JSONB DEFAULT '{}'::jsonb,
  creative_signal JSONB DEFAULT '{}'::jsonb,
  composite_health TEXT NOT NULL DEFAULT 'unknown'
    CHECK (composite_health IN ('healthy', 'watch', 'warning', 'critical', 'unknown')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, campaign_id)
);

CREATE INDEX idx_chs_user_health ON campaign_health_scores(user_id, composite_health);

ALTER TABLE campaign_health_scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own scores" ON campaign_health_scores FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own scores" ON campaign_health_scores FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own scores" ON campaign_health_scores FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own scores" ON campaign_health_scores FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert scores" ON campaign_health_scores FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update scores" ON campaign_health_scores FOR UPDATE USING (true);
