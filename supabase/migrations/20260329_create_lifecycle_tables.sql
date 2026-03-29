-- Lifecycle actions: all proposed agency-level actions (kill/test/scale/refresh)
CREATE TABLE lifecycle_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('ad', 'adset', 'campaign')),
  entity_id TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN (
    'kill_ad', 'kill_adset', 'promote_winner',
    'test_new_angle', 'test_new_audience',
    'scale_budget', 'reduce_budget', 'refresh_creative'
  )),
  severity TEXT NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'warning', 'critical')),
  reasoning TEXT,
  signal_data JSONB DEFAULT '{}'::jsonb,
  proposed_value JSONB DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'executed', 'dismissed', 'expired')),
  executed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Only one pending action per (user, campaign, entity, action_type) at a time
CREATE UNIQUE INDEX idx_la_pending
  ON lifecycle_actions(user_id, campaign_id, entity_type, entity_id, action_type)
  WHERE status = 'pending';
CREATE INDEX idx_la_user_campaign_status
  ON lifecycle_actions(user_id, campaign_id, status, created_at DESC);

ALTER TABLE lifecycle_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own actions" ON lifecycle_actions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own actions" ON lifecycle_actions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own actions" ON lifecycle_actions FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own actions" ON lifecycle_actions FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert actions" ON lifecycle_actions FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update actions" ON lifecycle_actions FOR UPDATE USING (true);

-- Test evaluations: winner detection at both ad and ad set level
CREATE TABLE test_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('ad', 'adset')),
  parent_id TEXT,
  variations JSONB NOT NULL DEFAULT '[]'::jsonb,
  winner_entity_id TEXT,
  winner_reason TEXT,
  chi_square_result JSONB DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'winner_found', 'no_winner', 'expired')),
  evaluated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- One active evaluation per (user, campaign, level, parent) at a time
CREATE UNIQUE INDEX idx_te_active
  ON test_evaluations(user_id, campaign_id, level, parent_id)
  WHERE status = 'running';
CREATE INDEX idx_te_user_campaign
  ON test_evaluations(user_id, campaign_id, evaluated_at DESC);

ALTER TABLE test_evaluations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own evaluations" ON test_evaluations FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own evaluations" ON test_evaluations FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own evaluations" ON test_evaluations FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own evaluations" ON test_evaluations FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert evaluations" ON test_evaluations FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update evaluations" ON test_evaluations FOR UPDATE USING (true);
