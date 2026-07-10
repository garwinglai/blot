-- Drop the two dead tables from the abandoned threshold-cascade design.
--
-- Background: the per-ad threshold-calibration layer (thresholdGenerator.js) was
-- removed as dead code earlier. Its two tables were left behind:
--
--   ad_outcomes         — per-ad verdict snapshots. NEVER written (writeAdOutcome.js
--                         was never built). Two readers existed (resolveAdOutcomesBands
--                         = band-cascade Tier 1a, and a chat context block); both are
--                         removed in the same change as this migration. 0 rows.
--   campaign_thresholds — LLM-generated per-campaign thresholds. Zero readers, zero
--                         writers anywhere in code. 0 rows.
--
-- The live path replaced both: expected bands come from product_learnings + LLM
-- research (Tier 2), and per-creative reads come from the live analyzer trajectory.
-- Neither table holds data, so this is a lossless cleanup.
--
-- Order: ad_outcomes first — it carries an FK to campaign_thresholds
-- (threshold_set_id). Dropping it first clears that reference so campaign_thresholds
-- drops clean. CASCADE is defensive against any leftover dependent objects.

DROP TABLE IF EXISTS ad_outcomes CASCADE;
DROP TABLE IF EXISTS campaign_thresholds CASCADE;
