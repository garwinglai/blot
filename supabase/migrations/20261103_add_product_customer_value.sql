-- What one customer is worth, stored on the product (owner call 2026-11-03).
--
-- A subscription's break-even ran on a lifetime value stored once per ACCOUNT
-- (business_economics.ltv_cents): nowhere in the UI, never correctable once set, and the
-- same number for every subscription product. It moves onto the product, where the
-- product panel edits it: "Lifetime value" for a subscription, "Value per customer" for a
-- service (one job, or monthly fee x months for a retainer). Physical and digital
-- products keep aov_cents.
--
-- business_economics.ltv_cents is NOT dropped: it stays as the fallback the money math
-- reads when a subscription product has no value of its own.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS customer_value_cents INTEGER;

COMMENT ON COLUMN products.customer_value_cents IS
  'What one customer is worth. Subscription: lifetime value per customer. Service: value of one customer (one job, or fee x months). NULL = not set.';

-- One-time backfill: a subscription product with no value takes its owner's account
-- lifetime value, so the number already in use moves onto the product unchanged.
UPDATE products p
SET customer_value_cents = be.ltv_cents
FROM business_economics be
WHERE p.user_id = be.user_id
  AND p.product_type = 'subscription'
  AND p.customer_value_cents IS NULL
  AND be.ltv_cents > 0;
