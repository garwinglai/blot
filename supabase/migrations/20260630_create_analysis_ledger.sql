-- ============================================================
-- Analysis ledger — the record of every NON-executable item Blot surfaces
-- in an analysis (advisories, questions it asks the owner, manual tasks it
-- asks them to do) plus the outcome the owner reports back.
--
-- Executable moves already have a ledger (lifecycle_actions + decision_log).
-- Advisories did not — they rode as immutable JSONB on campaign_health_scores
-- and could never be marked done, answered, or fed forward. This table gives
-- them a stable id + mutable status + captured answer, and lets a captured
-- number (a lead-to-sale close rate, an AOV) become a DURABLE FACT that feeds
-- future analysis and the deterministic economics.
--
-- Modeled on lifecycle_actions (20260329_create_lifecycle_tables.sql): TEXT +
-- CHECK columns (codebase convention, no native ENUMs), full owner RLS plus a
-- service insert/update policy so the cron/admin writer can populate it.
-- campaign_id is the meta_campaign_id TEXT, identical to lifecycle_actions.
-- ============================================================

CREATE TABLE analysis_ledger (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id     TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('advisory', 'question', 'manual_task', 'platform')),
  title           TEXT NOT NULL,
  detail          TEXT,
  status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'answered', 'completed', 'dismissed', 'expired')),
  answer_text     TEXT,
  monitor_note    TEXT,
  -- Durable facts: a captured value that should feed EVERY future analysis (and
  -- the math), not just this run. fact_scope 'business' = applies user-wide (a
  -- close rate spans every lead campaign); 'campaign' = this campaign only.
  is_durable_fact BOOLEAN NOT NULL DEFAULT false,
  fact_key        TEXT,
  fact_value      NUMERIC,
  fact_unit       TEXT,
  fact_scope      TEXT DEFAULT 'campaign'
                    CHECK (fact_scope IN ('campaign', 'business')),
  -- analysis_at (the run that surfaced this), source, target_ref, answer_kind,
  -- dismissed_at — same JSONB-rides-metadata pattern as lifecycle_actions.signal_data.
  signal_data     JSONB DEFAULT '{}'::jsonb,
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_al_user_campaign_status
  ON analysis_ledger(user_id, campaign_id, status, created_at DESC);
-- Durable-fact lookup (loadConfirmedFacts reads by user + fact_key).
CREATE INDEX idx_al_durable
  ON analysis_ledger(user_id, fact_key)
  WHERE is_durable_fact;

ALTER TABLE analysis_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own ledger" ON analysis_ledger FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own ledger" ON analysis_ledger FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own ledger" ON analysis_ledger FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own ledger" ON analysis_ledger FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert ledger" ON analysis_ledger FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update ledger" ON analysis_ledger FOR UPDATE USING (true);
