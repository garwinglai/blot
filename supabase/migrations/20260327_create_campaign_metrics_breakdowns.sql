-- Breakdown data (age, gender, placement, device, geo) per entity per day
CREATE TABLE campaign_metrics_breakdowns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  breakdown_type TEXT NOT NULL CHECK (breakdown_type IN ('age', 'gender', 'placement', 'device', 'geo')),
  breakdown_value TEXT NOT NULL,
  spend_cents INTEGER DEFAULT 0,
  impressions INTEGER DEFAULT 0,
  clicks INTEGER DEFAULT 0,
  conversions INTEGER DEFAULT 0,
  conversion_value_cents INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, date, entity_type, entity_id, breakdown_type, breakdown_value)
);

CREATE INDEX idx_cmb_user_entity_breakdown ON campaign_metrics_breakdowns(user_id, entity_id, breakdown_type, date DESC);

ALTER TABLE campaign_metrics_breakdowns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own breakdowns" ON campaign_metrics_breakdowns FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own breakdowns" ON campaign_metrics_breakdowns FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own breakdowns" ON campaign_metrics_breakdowns FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own breakdowns" ON campaign_metrics_breakdowns FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert breakdowns" ON campaign_metrics_breakdowns FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update breakdowns" ON campaign_metrics_breakdowns FOR UPDATE USING (true);
