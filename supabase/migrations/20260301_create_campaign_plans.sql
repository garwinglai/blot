-- Campaign Plans Table (Phase 2 - Plan-first campaign flow)
-- Stores structured campaign plans created by Plan Agent.

CREATE TABLE campaign_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'images_pending', 'ready', 'pushed')),
  plan_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_campaign_plans_user ON campaign_plans(user_id);
CREATE INDEX idx_campaign_plans_conversation ON campaign_plans(conversation_id) WHERE conversation_id IS NOT NULL;

ALTER TABLE campaign_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own plans"
  ON campaign_plans FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own plans"
  ON campaign_plans FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own plans"
  ON campaign_plans FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own plans"
  ON campaign_plans FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_campaign_plans_updated_at
  BEFORE UPDATE ON campaign_plans
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE campaign_plans IS 'Structured campaign plans from Plan Agent; status: draft→approved→images_pending→ready→pushed';
