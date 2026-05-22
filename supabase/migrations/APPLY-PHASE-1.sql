-- ============================================================
-- Phase 1 — strategist build foundation (5 migrations consolidated)
--
-- Paste this entire block into Supabase Studio → SQL Editor → New query
-- and run once. Each section is independent except 02 (ad_outcomes) which
-- references 01 (campaign_thresholds). Order matters.
--
-- Safe to re-run: every CREATE uses IF NOT EXISTS where possible. The
-- table CREATE TABLE statements will error on re-run (no IF NOT EXISTS
-- variant for the full statement we need) — if you need to re-run after
-- partial success, drop the affected tables first.
-- ============================================================


-- ──────────────────────────────────────────────────────────────
-- 01 — campaign_thresholds
-- ──────────────────────────────────────────────────────────────

CREATE TABLE campaign_thresholds (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id             UUID NOT NULL REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket_key          TEXT NOT NULL,
  generated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  generated_by        TEXT NOT NULL CHECK (generated_by IN
                        ('llm','learnings','cache','research','fallback')),
  llm_confidence      NUMERIC,
  llm_reasoning       TEXT,
  thresholds          JSONB NOT NULL,
  parent_threshold_id UUID REFERENCES campaign_thresholds(id) ON DELETE SET NULL,
  is_current          BOOLEAN NOT NULL DEFAULT true,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_campaign_thresholds_current
  ON campaign_thresholds(plan_id)
  WHERE is_current = true;

CREATE INDEX idx_campaign_thresholds_bucket
  ON campaign_thresholds(bucket_key, generated_at DESC);

CREATE INDEX idx_campaign_thresholds_parent
  ON campaign_thresholds(parent_threshold_id)
  WHERE parent_threshold_id IS NOT NULL;

CREATE INDEX idx_campaign_thresholds_user
  ON campaign_thresholds(user_id);

ALTER TABLE campaign_thresholds ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaign_thresholds_select_own"
  ON campaign_thresholds FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_insert_own"
  ON campaign_thresholds FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_update_own"
  ON campaign_thresholds FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_delete_own"
  ON campaign_thresholds FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_service_insert"
  ON campaign_thresholds FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "campaign_thresholds_service_update"
  ON campaign_thresholds FOR UPDATE
  TO service_role
  USING (true);

COMMENT ON TABLE campaign_thresholds IS
  'Versioned threshold storage per campaign. Partial unique index ensures exactly one is_current per plan. Regeneration creates new row with parent_threshold_id lineage.';

COMMENT ON COLUMN campaign_thresholds.bucket_key IS
  'sha256 hex of canonicalBucketForOutcomes() — different from funnelEstimator bucket.';

COMMENT ON COLUMN campaign_thresholds.generated_by IS
  'Which cascade tier produced this set: llm | learnings | cache | research | fallback.';

COMMENT ON COLUMN campaign_thresholds.is_current IS
  'Exactly one row per plan_id has this set to true (enforced by partial unique index).';


-- ──────────────────────────────────────────────────────────────
-- 02 — ad_outcomes (depends on 01)
-- ──────────────────────────────────────────────────────────────

CREATE TABLE ad_outcomes (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id                UUID REFERENCES generated_ads(id) ON DELETE CASCADE,
  campaign_id          TEXT,
  plan_id              UUID REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id              UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket_key           TEXT NOT NULL,
  verdict              TEXT CHECK (verdict IN ('scaled','killed','inconclusive','still_running','fading')),
  verdict_at           TIMESTAMPTZ,
  trigger_fired        TEXT,
  metrics_at_verdict   JSONB,
  threshold_at_verdict JSONB,
  threshold_set_id     UUID REFERENCES campaign_thresholds(id) ON DELETE SET NULL,
  user_approved        BOOLEAN,
  user_modified        JSONB,
  outcome_observed     JSONB,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ad_outcomes_bucket ON ad_outcomes(bucket_key, verdict);
CREATE INDEX idx_ad_outcomes_campaign ON ad_outcomes(campaign_id);
CREATE INDEX idx_ad_outcomes_plan ON ad_outcomes(plan_id, verdict_at DESC);
CREATE INDEX idx_ad_outcomes_user ON ad_outcomes(user_id);

ALTER TABLE ad_outcomes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ad_outcomes_select_own"
  ON ad_outcomes FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_insert_own"
  ON ad_outcomes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_update_own"
  ON ad_outcomes FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_delete_own"
  ON ad_outcomes FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_service_insert"
  ON ad_outcomes FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "ad_outcomes_service_update"
  ON ad_outcomes FOR UPDATE
  TO service_role
  USING (true);

COMMENT ON TABLE ad_outcomes IS
  'Per-ad verdict + metrics + thresholds snapshot at intervention time. Source of truth for threshold calibration, asset performance, and learnings-tier queries.';

COMMENT ON COLUMN ad_outcomes.bucket_key IS
  'sha256 hex of canonicalBucketForOutcomes() — different bucket from funnelEstimator.';

COMMENT ON COLUMN ad_outcomes.threshold_at_verdict IS
  'Inline JSONB snapshot. threshold_set_id FK provides normalized lookup; this column ensures audit trail survives if the threshold row is deleted.';

COMMENT ON COLUMN ad_outcomes.threshold_set_id IS
  'Pointer to the campaign_thresholds row that was is_current=true when this verdict fired.';


-- ──────────────────────────────────────────────────────────────
-- 03 — cohort_vision_cache
-- ──────────────────────────────────────────────────────────────

CREATE TABLE cohort_vision_cache (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     UUID NOT NULL REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cache_key   TEXT NOT NULL,
  result      JSONB NOT NULL,
  model       TEXT,
  cached_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(plan_id, cache_key)
);

CREATE INDEX idx_cohort_vision_cache_plan ON cohort_vision_cache(plan_id);
CREATE INDEX idx_cohort_vision_cache_user ON cohort_vision_cache(user_id);

ALTER TABLE cohort_vision_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cohort_vision_cache_select_own"
  ON cohort_vision_cache FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_insert_own"
  ON cohort_vision_cache FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_update_own"
  ON cohort_vision_cache FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_delete_own"
  ON cohort_vision_cache FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_service_insert"
  ON cohort_vision_cache FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "cohort_vision_cache_service_update"
  ON cohort_vision_cache FOR UPDATE
  TO service_role
  USING (true);

COMMENT ON TABLE cohort_vision_cache IS
  'Caches Sonnet vision pass output per cohort. Cache key = sha256 of sorted asset_ids. Invalidates automatically on asset change.';

COMMENT ON COLUMN cohort_vision_cache.cache_key IS
  'sha256 hex of sorted asset_ids in the cohort. Two cohorts with identical asset sets get the same key (and share the cached result).';


-- ──────────────────────────────────────────────────────────────
-- 04 — product_reviews + products.review_summary column
-- ──────────────────────────────────────────────────────────────

CREATE TABLE product_reviews (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source              TEXT NOT NULL,
  source_review_id    TEXT,
  rating              INTEGER CHECK (rating BETWEEN 1 AND 5),
  body                TEXT,
  reviewer_name       TEXT,
  reviewer_verified   BOOLEAN,
  reviewed_at         TIMESTAMPTZ,
  synced_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(product_id, source, source_review_id)
);

CREATE INDEX idx_product_reviews_product ON product_reviews(product_id, rating DESC);
CREATE INDEX idx_product_reviews_user ON product_reviews(user_id);
CREATE INDEX idx_product_reviews_reviewed_at ON product_reviews(product_id, reviewed_at DESC);

ALTER TABLE product_reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_reviews_select_own"
  ON product_reviews FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "product_reviews_insert_own"
  ON product_reviews FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "product_reviews_update_own"
  ON product_reviews FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "product_reviews_delete_own"
  ON product_reviews FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "product_reviews_service_insert"
  ON product_reviews FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "product_reviews_service_update"
  ON product_reviews FOR UPDATE
  TO service_role
  USING (true);

ALTER TABLE products ADD COLUMN IF NOT EXISTS review_summary JSONB;

COMMENT ON COLUMN products.review_summary IS
  E'Denormalized review summary refreshed on every sync:\n'
  '{\n'
  '  avg_rating, count,\n'
  '  distribution: { "5": n, "4": n, "3": n, "2": n, "1": n },\n'
  '  top_praise_themes: [string],\n'
  '  top_complaint_themes: [string],\n'
  '  last_synced_at\n'
  '}';

COMMENT ON TABLE product_reviews IS
  'Per-review records from Shopify (and future reviews apps). Hybrid storage pattern: this is source of truth; products.review_summary is the denormalized summary for fast UI.';


-- ──────────────────────────────────────────────────────────────
-- 05 — branding feedstock extensions
-- ──────────────────────────────────────────────────────────────

ALTER TABLE branding ADD COLUMN IF NOT EXISTS pain_points JSONB DEFAULT '[]'::jsonb;
ALTER TABLE branding ADD COLUMN IF NOT EXISTS use_cases JSONB DEFAULT '[]'::jsonb;
ALTER TABLE branding ADD COLUMN IF NOT EXISTS brand_story TEXT;
ALTER TABLE branding ADD COLUMN IF NOT EXISTS positioning_notes TEXT;
ALTER TABLE branding ADD COLUMN IF NOT EXISTS restricted_topics JSONB DEFAULT '[]'::jsonb;
ALTER TABLE branding ADD COLUMN IF NOT EXISTS brand_voice_examples TEXT[] DEFAULT '{}'::text[];

COMMENT ON COLUMN branding.pain_points IS
  'JSONB array of strings. Problems the product solves. Gold-standard source: product reviews. Feeds LLM creative generation prompts.';

COMMENT ON COLUMN branding.use_cases IS
  'JSONB array of strings. Situations the product is used in. Auto-derive from reviews + product copy.';

COMMENT ON COLUMN branding.brand_story IS
  'Founder / origin narrative. Powers founder-angle creative hooks.';

COMMENT ON COLUMN branding.positioning_notes IS
  'Free-form positioning text. NOT a structured enum — LLM reads intent. Premium vs mass, science vs story, key differentiator, competitive context.';

COMMENT ON COLUMN branding.restricted_topics IS
  'JSONB array of { topic, reason }. Compliance only, not taste.';

COMMENT ON COLUMN branding.brand_voice_examples IS
  'Array of 3-5 actual brand sentences. Highest-leverage brand-voice signal.';


-- ──────────────────────────────────────────────────────────────
-- Verification — run this after to confirm all 4 tables + 6 columns are present
-- ──────────────────────────────────────────────────────────────
--
-- SELECT
--   (SELECT 1 FROM information_schema.tables WHERE table_name = 'campaign_thresholds') AS has_campaign_thresholds,
--   (SELECT 1 FROM information_schema.tables WHERE table_name = 'ad_outcomes') AS has_ad_outcomes,
--   (SELECT 1 FROM information_schema.tables WHERE table_name = 'cohort_vision_cache') AS has_cohort_vision_cache,
--   (SELECT 1 FROM information_schema.tables WHERE table_name = 'product_reviews') AS has_product_reviews,
--   (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'review_summary') AS has_products_review_summary,
--   (SELECT count(*) FROM information_schema.columns WHERE table_name = 'branding' AND column_name IN ('pain_points','use_cases','brand_story','positioning_notes','restricted_topics','brand_voice_examples')) AS branding_new_col_count;
--
-- Expected: all 1, branding_new_col_count = 6.
