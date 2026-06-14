-- Atomic delete of draft campaigns + their plans.
--
-- The DELETE /api/campaigns endpoint previously removed campaign_plans and
-- campaigns in two separate statements (two round-trips, not atomic). If the
-- second failed — or the serverless function was killed between them — you
-- could orphan a campaign whose plan was already gone. This wraps both deletes
-- in one function so they commit or roll back together.
--
-- Order matters: plans FIRST (children — thresholds, cohort drafts,
-- creative_experiments, ad_outcomes, etc. — cascade off campaign_plans via
-- ON DELETE CASCADE), then the campaign entities. campaigns is referenced by
-- campaign_plans.campaign_entity_id ON DELETE SET NULL, so deleting campaigns
-- first would null the link and strand the plan — hence plans-first.
--
-- SECURITY INVOKER (not DEFINER): runs as the caller's role, so a user-scoped
-- client is still bound by RLS (can only delete their own plans/campaigns). We
-- also filter on auth.uid() explicitly as belt-and-braces and to return an
-- accurate deleted count. Targets specific tables — no injection or
-- privilege-escalation surface if an authenticated user calls it directly.

CREATE OR REPLACE FUNCTION delete_draft_campaigns(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_deleted integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM campaign_plans
    WHERE user_id = v_uid
      AND campaign_entity_id = ANY(p_ids);

  DELETE FROM campaigns
    WHERE user_id = v_uid
      AND id = ANY(p_ids);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;
