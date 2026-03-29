-- Daily campaign/adset/ad metric snapshots from Meta
CREATE TABLE campaign_metrics_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('campaign', 'adset', 'ad')),
  entity_id TEXT NOT NULL,
  campaign_id TEXT,
  adset_id TEXT,
  spend_cents INTEGER DEFAULT 0,
  impressions INTEGER DEFAULT 0,
  reach INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  conversions INTEGER DEFAULT 0,
  conversion_value_cents INTEGER DEFAULT 0,
  roas NUMERIC(8,4) DEFAULT 0,
  ctr NUMERIC(6,4) DEFAULT 0,
  cpc_cents INTEGER DEFAULT 0,
  cpm_cents INTEGER DEFAULT 0,
  frequency NUMERIC(6,2) DEFAULT 0,
  effective_status TEXT,
  quality_ranking TEXT,
  engagement_ranking TEXT,
  conversion_ranking TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, date, entity_type, entity_id)
);

CREATE INDEX idx_cmd_user_date ON campaign_metrics_daily(user_id, date DESC);
CREATE INDEX idx_cmd_user_campaign_date ON campaign_metrics_daily(user_id, campaign_id, date DESC);

ALTER TABLE campaign_metrics_daily ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own metrics" ON campaign_metrics_daily FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own metrics" ON campaign_metrics_daily FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own metrics" ON campaign_metrics_daily FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own metrics" ON campaign_metrics_daily FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert metrics" ON campaign_metrics_daily FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update metrics" ON campaign_metrics_daily FOR UPDATE USING (true);
