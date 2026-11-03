-- The close rate, saved once on the product (owner call 2026-11-03).
--
-- Blot asked "what share of signups become paying customers?" in campaign setup and again in the
-- campaign analysis, and the two answers never met: setup kept it in the chat's notes
-- (conversations.metadata.campaign_research.intake.close_rate_pct), the plan kept only the lead
-- value worked out from it, and the daily check read plan_data.close_rate_pct, which nothing ever
-- wrote. It moves onto the product, beside customer_value_cents, edited in the product panel and
-- read by setup, the analysis and the daily check.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS close_rate_pct NUMERIC(5,2)
  CHECK (close_rate_pct IS NULL OR (close_rate_pct > 0 AND close_rate_pct <= 100));

COMMENT ON COLUMN products.close_rate_pct IS
  'Percent of leads or signups that become paying customers (25 = 1 in 4). NULL = not set.';

-- One-time backfill: each product takes the newest close rate its owner gave in a campaign setup
-- for that product, so an answer already given is not asked again.
UPDATE products p
SET close_rate_pct = latest.rate
FROM (
  SELECT DISTINCT ON (c.metadata->>'active_product_id')
    c.metadata->>'active_product_id' AS product_id,
    c.user_id,
    (c.metadata->'campaign_research'->'intake'->>'close_rate_pct')::NUMERIC AS rate
  FROM conversations c
  WHERE c.metadata->>'active_product_id' IS NOT NULL
    AND (c.metadata->'campaign_research'->'intake'->>'close_rate_pct') IS NOT NULL
  ORDER BY c.metadata->>'active_product_id', c.updated_at DESC
) latest
WHERE p.id::text = latest.product_id
  AND p.user_id = latest.user_id
  AND p.close_rate_pct IS NULL
  AND latest.rate > 0 AND latest.rate <= 100;
