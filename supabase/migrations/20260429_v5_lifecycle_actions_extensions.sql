-- ============================================================
-- v5 Phase A — lifecycle_actions: extend action_type CHECK + add 3 columns
--
-- Source: BLOT-V5-ARCHITECTURE.md §15 (action types table), §19 (schema additions).
-- Phase: A (database substrate, no behavior change).
--
-- The existing schema (20260329_create_lifecycle_tables.sql) admits 8 legacy
-- action types. v5 introduces 22 new types from master §15 plus
-- `detected_user_action` (for unrecognized changes detected via Meta sync).
--
-- Strategy: drop and recreate the CHECK as the union of legacy 8 + v5 22 + 1
-- = 31 distinct values. Existing rows keep working. Postgres TEXT-with-CHECK
-- (the codebase convention) requires this drop/recreate dance; native ENUMs
-- not introduced (would diverge from existing patterns).
--
-- Pre-flight check (already run, returned []): existing rows are subset.
-- ============================================================

ALTER TABLE lifecycle_actions
  DROP CONSTRAINT IF EXISTS lifecycle_actions_action_type_check;

ALTER TABLE lifecycle_actions
  ADD CONSTRAINT lifecycle_actions_action_type_check CHECK (action_type IN (
    -- Legacy 8 (preserved for backward compat — existing code keeps emitting these)
    'kill_ad', 'kill_adset', 'promote_winner',
    'test_new_angle', 'test_new_audience',
    'scale_budget', 'reduce_budget', 'refresh_creative',

    -- v5: 22 action types from BLOT-V5-ARCHITECTURE.md §15
    'creative_rotation', 'creative_kill', 'add_creative_to_existing_adset',
    'audience_edit', 'budget_change_under_20pct', 'budget_change_over_20pct',
    'offer_change', 'lp_change', 'link_landing_page_change',
    'pause_campaign', 'unpause_campaign', 'optimization_event_change',
    'placement_edit', 'bid_strategy_change', 'schedule_change',
    'geo_edit', 'age_or_gender_edit', 'product_swap', 'pixel_reconnect',
    'regenerate_plan', 'remove_winning_ad',

    -- v5: catch-all for unrecognized changes detected via Meta sync (§15)
    'detected_user_action'
  ));

-- v5 metadata carried per action row.
-- - re_evaluation_schedule: cadence array per action-type table (e.g. {"days":[3,5,7]})
-- - suppression_until:      analyzer subtracts from "can fire finding" each tick
-- - meta_learning_impact:   one of "none"|"partial reset"|"full reset"|"terminal"
ALTER TABLE lifecycle_actions
  ADD COLUMN IF NOT EXISTS re_evaluation_schedule JSONB,
  ADD COLUMN IF NOT EXISTS suppression_until      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS meta_learning_impact   TEXT;

COMMENT ON COLUMN lifecycle_actions.re_evaluation_schedule IS 'v5: re-evaluation cadence per action type. See BLOT-V5-ARCHITECTURE.md §15.';
COMMENT ON COLUMN lifecycle_actions.suppression_until      IS 'v5: analyzer suppression window — do not fire same finding before this timestamp. See BLOT-V5-ARCHITECTURE.md §15.';
COMMENT ON COLUMN lifecycle_actions.meta_learning_impact   IS 'v5: Meta delivery learning impact (none|partial|full|terminal). See BLOT-V5-ARCHITECTURE.md §15.';
