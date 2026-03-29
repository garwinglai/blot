-- Funnel action data per ad per day (impressions → clicks → LPV → ATC → checkout → purchase)
CREATE TABLE campaign_funnel_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  ad_id TEXT NOT NULL,
  campaign_id TEXT,
  impressions INTEGER DEFAULT 0,
  link_clicks INTEGER DEFAULT 0,
  landing_page_views INTEGER DEFAULT 0,
  add_to_carts INTEGER DEFAULT 0,
  initiate_checkouts INTEGER DEFAULT 0,
  purchases INTEGER DEFAULT 0,
  conversion_rates JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, date, ad_id)
);

CREATE INDEX idx_cfd_user_campaign_date ON campaign_funnel_daily(user_id, campaign_id, date DESC);

ALTER TABLE campaign_funnel_daily ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own funnel" ON campaign_funnel_daily FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own funnel" ON campaign_funnel_daily FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own funnel" ON campaign_funnel_daily FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own funnel" ON campaign_funnel_daily FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert funnel" ON campaign_funnel_daily FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update funnel" ON campaign_funnel_daily FOR UPDATE USING (true);
