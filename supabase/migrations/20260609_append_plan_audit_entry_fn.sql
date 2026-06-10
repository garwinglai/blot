-- Atomic, append-only audit-log writer for campaign_plans.
--
-- Replaces the never-built generic `jsonb_array_append` RPC. appendAuditEntry()
-- fell back to read-modify-write, which is NOT atomic: two entries written at
-- the same instant clobber each other (last write wins, one entry silently
-- lost). For a record-of-truth audit log that's a real defect.
--
-- This does the append in a single UPDATE. Concurrent appends serialize on the
-- row lock and, under READ COMMITTED, the second re-reads the post-commit
-- audit_log before appending — so every entry is preserved.
--
-- SECURITY INVOKER (not DEFINER) on purpose: it runs as the caller's role, so a
-- user-scoped client is still bound by RLS (can only touch their own plans) and
-- the service-role admin client (background analyzers) bypasses RLS as it does
-- today. Targeting campaign_plans.audit_log specifically — not a generic
-- table/column primitive — means there is no injection or privilege-escalation
-- surface if an authenticated user calls it directly.

CREATE OR REPLACE FUNCTION append_plan_audit_entry(p_plan_id uuid, p_entry jsonb)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE campaign_plans
    SET audit_log = COALESCE(audit_log, '[]'::jsonb) || jsonb_build_array(p_entry)
    WHERE id = p_plan_id;
$$;
