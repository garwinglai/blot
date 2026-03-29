-- Plan versioning: version counter, audit log, viability check, and phase tracking.
-- Supports lifecycle audit trail and strategic snapshots on version bumps.

ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS audit_log JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS viability JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS current_phase TEXT NOT NULL DEFAULT 'learning'
    CHECK (current_phase IN ('learning', 'optimizing', 'scaling', 'paused'));

COMMENT ON COLUMN campaign_plans.version IS 'Strategic version counter — bumps on objective, audience, phase, angle, structure, or budget >20% changes';
COMMENT ON COLUMN campaign_plans.audit_log IS 'Append-only JSONB array of audit entries with optional strategic snapshots on version bumps';
COMMENT ON COLUMN campaign_plans.viability IS 'Learning phase viability check result from plan creation/update';
COMMENT ON COLUMN campaign_plans.current_phase IS 'Campaign lifecycle phase: learning → optimizing → scaling → paused';
