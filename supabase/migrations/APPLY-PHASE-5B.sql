-- ============================================================
-- Phase 5B — creative_cohort_drafts table
--
-- Paste this entire block into Supabase Studio → SQL Editor → New query
-- and run once. Safe to re-run only after dropping the table.
-- ============================================================

CREATE TABLE creative_cohort_drafts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     UUID NOT NULL REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  creatives   JSONB NOT NULL DEFAULT '[]'::jsonb,
  locked_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(plan_id)
);

CREATE INDEX idx_creative_cohort_drafts_user ON creative_cohort_drafts(user_id);
CREATE INDEX idx_creative_cohort_drafts_updated ON creative_cohort_drafts(updated_at DESC);

ALTER TABLE creative_cohort_drafts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "creative_cohort_drafts_select_own"
  ON creative_cohort_drafts FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "creative_cohort_drafts_insert_own"
  ON creative_cohort_drafts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "creative_cohort_drafts_update_own"
  ON creative_cohort_drafts FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "creative_cohort_drafts_delete_own"
  ON creative_cohort_drafts FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "creative_cohort_drafts_service_insert"
  ON creative_cohort_drafts FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "creative_cohort_drafts_service_update"
  ON creative_cohort_drafts FOR UPDATE
  TO service_role
  USING (true);

CREATE OR REPLACE FUNCTION _touch_creative_cohort_drafts_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER creative_cohort_drafts_touch_updated
BEFORE UPDATE ON creative_cohort_drafts
FOR EACH ROW EXECUTE FUNCTION _touch_creative_cohort_drafts_updated_at();

COMMENT ON TABLE creative_cohort_drafts IS
  'In-flight creative editor session. One draft per plan. Source of truth for the 3-column editor + chat ↔ wizard sync.';

COMMENT ON COLUMN creative_cohort_drafts.creatives IS
  'Array of creative objects. Shape defined in src/lib/ads/cohortDraft/cohortDraftShape.js.';

COMMENT ON COLUMN creative_cohort_drafts.locked_state IS
  'Per-ad row locks: { "0": { angle, hook, asset, cta, copy } }. Booleans. Blot respects locked rows unless user asks to unlock.';

-- ──────────────────────────────────────────────────────────────
-- Verification — run after to confirm table + columns
-- ──────────────────────────────────────────────────────────────
--
-- SELECT
--   (SELECT 1 FROM information_schema.tables WHERE table_name = 'creative_cohort_drafts') AS has_table,
--   (SELECT count(*) FROM information_schema.columns WHERE table_name = 'creative_cohort_drafts') AS col_count,
--   (SELECT count(*) FROM pg_policies WHERE tablename = 'creative_cohort_drafts') AS policy_count;
--
-- Expected: has_table=1, col_count=7, policy_count=6.
