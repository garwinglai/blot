-- ============================================================
-- product_reviews — per-review records pulled from Shopify
-- (and future 3rd-party reviews apps).
--
-- Hybrid storage pattern: this table holds individual reviews
-- (source of truth, paginates, filterable by rating); the
-- products.review_summary JSONB column (added below) holds the
-- denormalized summary (avg, count, themes) for fast UI access.
--
-- Why hybrid: Popular products have hundreds/thousands of
-- reviews. JSONB on products gets unwieldy fast. Separate table
-- lets us paginate, filter by rating, and aggregate for theme
-- extraction. Summary JSONB keeps the 5-star UI + theme display
-- fast without joining.
--
-- Sync:
--   - Initial backfill on Shopify connect
--   - Manual refresh via UI button
--   - Future: daily cron for users with Shopify connected
--   - Future: 3rd-party reviews apps (Judge.me, Yotpo, etc.)
--     write into this same table with their own source value
-- ============================================================

CREATE TABLE product_reviews (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- 'shopify' for native, 'judge_me' / 'yotpo' / 'stamped' /
  -- 'loox' / 'manual' for others. Future-proof; v1 ships
  -- shopify only.
  source              TEXT NOT NULL,
  source_review_id    TEXT,             -- platform's review ID (for dedup on resync)

  rating              INTEGER CHECK (rating BETWEEN 1 AND 5),
  body                TEXT,
  reviewer_name       TEXT,
  reviewer_verified   BOOLEAN,

  -- Original review timestamp from the source platform.
  -- created_at below is when WE recorded it.
  reviewed_at         TIMESTAMPTZ,

  synced_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Dedup: re-pulling the same source won't insert duplicates.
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

-- ============================================================
-- products.review_summary — denormalized summary for fast UI
-- access (5-star icon on ProductRow needs avg + count, not a
-- 200-row fetch).
-- ============================================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS review_summary JSONB;

COMMENT ON COLUMN products.review_summary IS
  E'Denormalized review summary refreshed on every sync:\n'
  '{\n'
  '  avg_rating, count,\n'
  '  distribution: { "5": n, "4": n, "3": n, "2": n, "1": n },\n'
  '  top_praise_themes: [string],     // LLM-derived after sync\n'
  '  top_complaint_themes: [string],  // LLM-derived after sync\n'
  '  last_synced_at\n'
  '}';

COMMENT ON TABLE product_reviews IS
  'Per-review records from Shopify (and future reviews apps). Hybrid storage pattern: this is source of truth; products.review_summary is the denormalized summary for fast UI.';
