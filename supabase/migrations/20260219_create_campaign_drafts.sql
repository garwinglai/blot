-- Campaign Drafts Table (Phase 1 - Structured Draft Engine)
-- Stores draft campaigns from chat; no publishing yet.

CREATE TABLE campaign_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'intake'
    CHECK (status IN ('intake', 'clarify', 'propose', 'review', 'edit', 'confirm')),
  objective TEXT,
  budget_total_cents INTEGER,
  campaign_name TEXT,
  ad_sets JSONB DEFAULT '[]'::jsonb,
  ads JSONB DEFAULT '[]'::jsonb,
  guardrail_results JSONB DEFAULT '{}'::jsonb,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_campaign_drafts_user_status ON campaign_drafts(user_id, status);
CREATE INDEX idx_campaign_drafts_conversation ON campaign_drafts(conversation_id) WHERE conversation_id IS NOT NULL;

ALTER TABLE campaign_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own drafts"
  ON campaign_drafts FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own drafts"
  ON campaign_drafts FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own drafts"
  ON campaign_drafts FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own drafts"
  ON campaign_drafts FOR DELETE USING (auth.uid() = user_id);

CREATE TRIGGER update_campaign_drafts_updated_at
  BEFORE UPDATE ON campaign_drafts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE campaign_drafts IS 'Draft campaigns from chat; status machine: intake→clarify→propose→review→edit→confirm';
