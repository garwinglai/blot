-- Creative Experiments Table (Phase 2 - Creative & Strategy Engine)
-- Stores AI-generated creative batches (hooks, headlines, copy, CTAs) per campaign draft.
-- User approves via CreativeBatchApprovalCard; approved data ready for Phase 3.

CREATE TABLE creative_experiments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  draft_id UUID NOT NULL REFERENCES campaign_drafts(id) ON DELETE CASCADE,
  angle_id TEXT,
  persona_inferred TEXT,
  hooks JSONB DEFAULT '[]'::jsonb,
  headlines JSONB DEFAULT '[]'::jsonb,
  primary_text JSONB DEFAULT '[]'::jsonb,
  ctas JSONB DEFAULT '[]'::jsonb,
  creative_direction_notes TEXT,
  brand_tone_score NUMERIC(3,2) CHECK (brand_tone_score >= 0 AND brand_tone_score <= 1),
  status TEXT NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'approved', 'rejected')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_creative_experiments_user ON creative_experiments(user_id);
CREATE INDEX idx_creative_experiments_draft ON creative_experiments(draft_id);
CREATE INDEX idx_creative_experiments_status ON creative_experiments(user_id, status);

ALTER TABLE creative_experiments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own experiments"
  ON creative_experiments FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own experiments"
  ON creative_experiments FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own experiments"
  ON creative_experiments FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own experiments"
  ON creative_experiments FOR DELETE USING (auth.uid() = user_id);

COMMENT ON TABLE creative_experiments IS 'Phase 2: AI-generated creative batches per campaign draft; proposed→approved/rejected via approval card';
