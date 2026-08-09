-- Close cross-user write access on twelve analyzer/notification tables.
--
-- Each of these tables carries a correct owner-scoped policy ("Users can
-- update own X" — USING auth.uid() = user_id) AND a second policy named
-- "Service can insert/update X" whose expression is literally `true`, granted
-- TO public. In Postgres, `public` is EVERY role (anon and authenticated
-- included), and RLS policies are OR'd together — so the permissive policy
-- swallows the scoped one. Any signed-in user could UPDATE or INSERT ANY row
-- in these tables, including other users': falsifying campaign metrics,
-- rewriting the analysis/decision audit trail, or injecting notifications into
-- someone else's account. (SELECT was never affected — reads stayed scoped, so
-- this was an integrity hole, not a data-leak hole.)
--
-- These policies were never needed. `service_role` has BYPASSRLS, so the crons
-- and the analysis pipeline (which write with the service key) are unaffected
-- by dropping them. Newer tables in this schema — plan_checkpoints,
-- product_learnings, cron_metrics — already use the correct `TO service_role`
-- form; these twelve are the pre-existing ones that used `TO public`.
--
-- Safety: every table below was verified to have a scoped INSERT, UPDATE and
-- SELECT counterpart before this migration was written, so legitimate
-- same-user writes keep working.

BEGIN;

DROP POLICY IF EXISTS "Service can insert ledger"      ON public.analysis_ledger;
DROP POLICY IF EXISTS "Service can update ledger"      ON public.analysis_ledger;

DROP POLICY IF EXISTS "Service can insert funnel"      ON public.campaign_funnel_daily;
DROP POLICY IF EXISTS "Service can update funnel"      ON public.campaign_funnel_daily;

DROP POLICY IF EXISTS "Service can insert scores"      ON public.campaign_health_scores;
DROP POLICY IF EXISTS "Service can update scores"      ON public.campaign_health_scores;

DROP POLICY IF EXISTS "Service can insert breakdowns"  ON public.campaign_metrics_breakdowns;
DROP POLICY IF EXISTS "Service can update breakdowns"  ON public.campaign_metrics_breakdowns;

DROP POLICY IF EXISTS "Service can insert metrics"     ON public.campaign_metrics_daily;
DROP POLICY IF EXISTS "Service can update metrics"     ON public.campaign_metrics_daily;

DROP POLICY IF EXISTS "Service can insert decisions"   ON public.decision_log;
DROP POLICY IF EXISTS "Service can update decisions"   ON public.decision_log;

DROP POLICY IF EXISTS "Service can insert diagnoses"   ON public.diagnosis_results;
DROP POLICY IF EXISTS "Service can update diagnoses"   ON public.diagnosis_results;

DROP POLICY IF EXISTS "Service can insert actions"     ON public.lifecycle_actions;
DROP POLICY IF EXISTS "Service can update actions"     ON public.lifecycle_actions;

DROP POLICY IF EXISTS "Service can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Service can update notifications" ON public.notifications;

DROP POLICY IF EXISTS "Service can insert pixel health"  ON public.pixel_health_snapshots;
DROP POLICY IF EXISTS "Service can update pixel health"  ON public.pixel_health_snapshots;

DROP POLICY IF EXISTS "Service can insert orders"      ON public.shopify_orders_daily;
DROP POLICY IF EXISTS "Service can update orders"      ON public.shopify_orders_daily;

DROP POLICY IF EXISTS "Service can insert evaluations" ON public.test_evaluations;
DROP POLICY IF EXISTS "Service can update evaluations" ON public.test_evaluations;

-- The waitlist is a list of prospect email addresses. This policy let ANY
-- signed-in user read the whole table. The only code that reads it is
-- grantSignupCredits(), which uses the service-role client, so nothing needs
-- the authenticated-role read. The anon INSERT policy is left in place — that
-- one is the public waitlist signup and is intentional.
DROP POLICY IF EXISTS "Enable read for authenticated users" ON public.waitlist;

COMMIT;
