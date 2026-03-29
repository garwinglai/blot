-- Track recommendation outcomes (measured 72h after action)
CREATE TABLE decision_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id TEXT,
  diagnosis_id UUID REFERENCES diagnosis_results(id) ON DELETE SET NULL,
  recommendation TEXT,
  action_taken TEXT,
  pre_metrics JSONB,
  post_metrics JSONB,
  outcome TEXT,
  measured_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_dl_user ON decision_log(user_id, created_at DESC);

ALTER TABLE decision_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own decisions" ON decision_log FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own decisions" ON decision_log FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own decisions" ON decision_log FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own decisions" ON decision_log FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert decisions" ON decision_log FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update decisions" ON decision_log FOR UPDATE USING (true);
