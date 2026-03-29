-- Diagnosis outputs from the rule engine
CREATE TABLE diagnosis_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL,
  rule_key TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'watch', 'warning', 'critical')),
  title TEXT NOT NULL,
  description TEXT,
  prescription TEXT,
  signal_data JSONB DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'dismissed', 'expired')),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Only one pending diagnosis per (user, campaign, rule) at a time
CREATE UNIQUE INDEX idx_dr_pending ON diagnosis_results(user_id, campaign_id, rule_key) WHERE status = 'pending';
CREATE INDEX idx_dr_user_status ON diagnosis_results(user_id, status, created_at DESC);

ALTER TABLE diagnosis_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own diagnoses" ON diagnosis_results FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own diagnoses" ON diagnosis_results FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own diagnoses" ON diagnosis_results FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own diagnoses" ON diagnosis_results FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert diagnoses" ON diagnosis_results FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update diagnoses" ON diagnosis_results FOR UPDATE USING (true);
