-- ============================================================
-- v5 Phase A — plan_checkpoints: dynamic timeline anchoring
--
-- Source: BLOT-V5-ARCHITECTURE.md §14 (plan checkpoints), §19 (schema additions).
-- Phase: A (database substrate, no behavior change).
--
-- v5 makes plan_checkpoints a mutable forward-looking timeline:
--  - past checkpoints (date <= today) immutable
--  - future checkpoints can be marked `superseded` when user actions a change
--  - new checkpoints anchor to the lifecycle_action that triggered the
--    timeline reshape
--
-- Adds:
--  - anchored_to_action_id : FK to lifecycle_actions (ON DELETE SET NULL)
--  - supersedes            : array of checkpoint ids this row replaces
--  - projected_state       : projected metrics + verdict for this checkpoint
--  - status CHECK extended : scheduled | completed | superseded | cancelled
--                            (legacy 'pending' preserved)
--
-- Today's `status` column is plain TEXT with default 'pending' and no CHECK.
-- v5 introduces a CHECK that admits the legacy value plus the v5 enum.
--
-- Pre-flight check (already run, returned []): existing rows are subset.
-- ============================================================

ALTER TABLE plan_checkpoints
  ADD COLUMN IF NOT EXISTS anchored_to_action_id UUID
    REFERENCES lifecycle_actions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supersedes      TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS projected_state JSONB;

-- Replace the implicit (no-CHECK) status with a v5 CHECK that accepts the
-- legacy default value plus the v5 enum. Drop-if-exists is defensive — if
-- a CHECK was added by a future migration that ran first, this stays safe.
ALTER TABLE plan_checkpoints
  DROP CONSTRAINT IF EXISTS plan_checkpoints_status_check;

ALTER TABLE plan_checkpoints
  ADD CONSTRAINT plan_checkpoints_status_check CHECK (status IN (
    'pending',                                 -- legacy default (preserved)
    'scheduled', 'completed', 'superseded', 'cancelled'  -- v5 (BLOT-V5-ARCHITECTURE.md §14)
  ));

CREATE INDEX IF NOT EXISTS idx_plan_checkpoints_anchored_action
  ON plan_checkpoints (anchored_to_action_id)
  WHERE anchored_to_action_id IS NOT NULL;

COMMENT ON COLUMN plan_checkpoints.anchored_to_action_id IS 'v5: lifecycle_action that triggered this timeline anchor. See BLOT-V5-ARCHITECTURE.md §14.';
COMMENT ON COLUMN plan_checkpoints.supersedes            IS 'v5: checkpoint ids this row replaces (forward-looking only). See BLOT-V5-ARCHITECTURE.md §14.';
COMMENT ON COLUMN plan_checkpoints.projected_state       IS 'v5: projected metrics + verdict for this checkpoint. See BLOT-V5-ARCHITECTURE.md §14.';
