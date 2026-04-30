-- ============================================================
-- v5 Phase A — folklore_validation_log (NEW TABLE, append-only)
--
-- Source: BLOT-V5-ARCHITECTURE.md §21 (telemetry + folklore validation),
--         §19 (schema additions), §26 (anti-patterns).
-- Phase: A (database substrate, no behavior change).
--
-- The second of two locked new tables for v5. Append-only — must not mix
-- with operational queues like lifecycle_actions or diagnosis_results.
-- A weekly cron (built in Phase F) reads diagnosis_results rows where
-- rule_confidence_at_fire = LOW or MEDIUM, joins with metrics + user_action
-- + outcome, and writes here. Quarterly review by founder via SQL (§21).
-- ============================================================

CREATE TABLE IF NOT EXISTS folklore_validation_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  rule_id     TEXT NOT NULL,
  plan_id     UUID REFERENCES campaign_plans(id) ON DELETE SET NULL,
  campaign_id TEXT,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  fired_at       TIMESTAMPTZ NOT NULL,
  observed_value NUMERIC,
  threshold      NUMERIC,
  deviation_pct  NUMERIC,

  pre_state      JSONB DEFAULT '{}'::jsonb,
  post_state_5d  JSONB,
  post_state_7d  JSONB,
  post_state_14d JSONB,

  -- Optional FK to lifecycle_actions: present when the user took an action
  -- that responded to this rule firing.
  user_action_id UUID REFERENCES lifecycle_actions(id) ON DELETE SET NULL,

  -- Per §21: outcome classifications defined in playbook code, locked v1.
  outcome_classification TEXT CHECK (
    outcome_classification IS NULL OR outcome_classification IN (
      'rule_was_right', 'rule_was_wrong', 'ambiguous'
    )
  ),

  resolution_state TEXT CHECK (
    resolution_state IS NULL OR resolution_state IN (
      'open', 'measured', 'inconclusive'
    )
  ),

  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fvl_rule_fired
  ON folklore_validation_log (rule_id, fired_at DESC);
CREATE INDEX IF NOT EXISTS idx_fvl_user_fired
  ON folklore_validation_log (user_id, fired_at DESC);

ALTER TABLE folklore_validation_log ENABLE ROW LEVEL SECURITY;

-- Append-only policy pattern: users SELECT only; cron (service role) INSERT/UPDATE.
-- No user INSERT/UPDATE/DELETE policy — keeps the log immutable from user perspective.
CREATE POLICY "Users can view own folklore log"
  ON folklore_validation_log FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Service can insert folklore log"
  ON folklore_validation_log FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update folklore log"
  ON folklore_validation_log FOR UPDATE USING (true);

COMMENT ON TABLE  folklore_validation_log                        IS 'v5: append-only — tracks LOW/MEDIUM-confidence rule firings + 5/7/14d outcomes. See BLOT-V5-ARCHITECTURE.md §21.';
COMMENT ON COLUMN folklore_validation_log.outcome_classification IS 'rule_was_right | rule_was_wrong | ambiguous. NULL until cron measures. See BLOT-V5-ARCHITECTURE.md §21.';
COMMENT ON COLUMN folklore_validation_log.resolution_state      IS 'open | measured | inconclusive. NULL = not yet processed.';
