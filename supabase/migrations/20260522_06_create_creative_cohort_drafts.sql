-- ============================================================
-- creative_cohort_drafts — durable storage for the in-flight creative
-- editor session (the 3-column UI in Phase 5C).
--
-- Why a separate table (not JSONB on campaign_plans):
--   - Cleaner queries (list drafts, find by user, count completes)
--   - Durable across sessions (user can return to a half-finished
--     cohort across devices)
--   - Supports multiple drafts per plan in the future (e.g. A/B
--     experimentation on cohort composition itself)
--
-- One draft per plan at v1 — enforced by the UNIQUE constraint on
-- plan_id. The chat ↔ wizard sync writes to this row; the API exposes
-- GET/PUT/PATCH semantics over it.
--
-- creatives JSONB shape (per row in the array):
--   {
--     ad_index, ad_set_role,
--     angle: { label, framework, awareness_level },
--     hook, asset_id, cta,
--     copy: { primary_texts[], headlines[], descriptions[] },
--     status: 'empty' | 'in_progress' | 'complete'
--   }
--
-- locked_state JSONB shape:
--   { "0": { angle, hook, asset, cta, copy }, "1": {...} } (booleans)
--
-- See src/lib/ads/cohortDraft/cohortDraftShape.js for canonical shape
-- helpers (deriveStatus, isRowLocked, etc.).
-- ============================================================

CREATE TABLE creative_cohort_drafts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     UUID NOT NULL REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Array of creative objects (see file comment for shape).
  creatives   JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Per-ad lock state (see file comment).
  locked_state JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- v1: one draft per plan. If we add A/B drafts later, drop this
  -- and add a `name` or `variant` column to disambiguate.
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

-- Touch updated_at on every UPDATE. Reduces client-side bookkeeping.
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
