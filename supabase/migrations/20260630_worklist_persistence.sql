-- ============================================================
-- Persistent worklist — the report's recommended moves + advisories no longer
-- wipe-and-replace on reanalyze. They PERSIST and reconcile: Blot re-ranks the
-- board each run, clears cards the fresh read resolved, and adds new ones, so an
-- open card the owner hasn't acted on survives instead of being dropped or re-minted.
--
-- These columns back that lifecycle on both worklist tables (lifecycle_actions =
-- executable moves, analysis_ledger = checks/questions/manual tasks).
-- ============================================================

-- 1) Priority — Blot's synthesized importance, re-ranked every analysis so the board
--    reads most-important-first. NULL (unranked / legacy rows) sorts last.
ALTER TABLE lifecycle_actions ADD COLUMN IF NOT EXISTS priority_rank SMALLINT;
ALTER TABLE analysis_ledger   ADD COLUMN IF NOT EXISTS priority_rank SMALLINT;

-- 2) 'cleared' terminal status — a card Blot's new read resolved ON ITS OWN (the metric
--    recovered, or the owner changed something that fixed it), distinct from owner-dismissed
--    and owner-completed. Shows in the Completed history with its reason.
ALTER TABLE lifecycle_actions DROP CONSTRAINT IF EXISTS lifecycle_actions_status_check;
ALTER TABLE lifecycle_actions ADD  CONSTRAINT lifecycle_actions_status_check
  CHECK (status IN ('pending', 'approved', 'executed', 'dismissed', 'expired', 'cleared'));

ALTER TABLE analysis_ledger DROP CONSTRAINT IF EXISTS analysis_ledger_status_check;
ALTER TABLE analysis_ledger ADD  CONSTRAINT analysis_ledger_status_check
  CHECK (status IN ('open', 'answered', 'completed', 'dismissed', 'expired', 'cleared'));

-- 3) Why a card was cleared ("frequency recovered to 1.8x") — the plain reason shown in history.
ALTER TABLE lifecycle_actions ADD COLUMN IF NOT EXISTS resolution_reason TEXT;
ALTER TABLE analysis_ledger   ADD COLUMN IF NOT EXISTS resolution_reason TEXT;

-- 4) resolved_at on lifecycle_actions (analysis_ledger already has it) — stamped when a move is
--    cleared, so both worklist tables share the same resolve shape.
ALTER TABLE lifecycle_actions ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
