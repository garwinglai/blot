-- ============================================================
-- v5 Phase A — diagnosis_results: extend status CHECK with 4 lifecycle states
--
-- Source: BLOT-V5-ARCHITECTURE.md §12 (finding lifecycle), §19 (schema additions).
-- Phase: A (database substrate, no behavior change).
--
-- Existing schema (20260327_create_diagnosis_results.sql) admits 4 statuses:
--   pending, approved, dismissed, expired
--
-- v5 adds 4 lifecycle states for finding auto-resolution and regression:
--   - auto_resolved                    : band recovered, no user action
--   - auto_resolved_after_action       : user actioned + band recovered
--   - auto_resolved_with_new_reasoning : recovered with different reasoning;
--                                         re-surface to user
--   - regressed                        : previously resolved, now firing again
--                                         (linked via regression_of)
--
-- Pre-flight check (already run, returned []): existing rows are subset.
-- ============================================================

ALTER TABLE diagnosis_results
  DROP CONSTRAINT IF EXISTS diagnosis_results_status_check;

ALTER TABLE diagnosis_results
  ADD CONSTRAINT diagnosis_results_status_check CHECK (status IN (
    -- Legacy (preserved)
    'pending', 'approved', 'dismissed', 'expired',
    -- v5 (BLOT-V5-ARCHITECTURE.md §12)
    'auto_resolved',
    'auto_resolved_after_action',
    'auto_resolved_with_new_reasoning',
    'regressed'
  ));
