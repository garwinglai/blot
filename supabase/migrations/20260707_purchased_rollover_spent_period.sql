-- Scope the purchased-usage numerator to a time window (the billing period), so
-- the "Purchased credits" bar answers the same question the plan bar does — how
-- much you've burned THIS period — instead of an ever-growing lifetime total.
--
-- Purchased credits are a never-expiring wallet with no natural denominator, so a
-- lifetime "% used" drifts upward forever as you top up and eventually means
-- nothing. Windowing to the current period keeps it bounded and resets it each
-- renewal, parallel to the plan bar. p_since NULL = all-time (free users, who
-- have no billing period).
--
-- Adds an optional p_since arg. Changing the arg list means DROP + CREATE.

DROP FUNCTION IF EXISTS public.purchased_rollover_spent(uuid);

CREATE OR REPLACE FUNCTION public.purchased_rollover_spent(p_user_id uuid, p_since timestamptz DEFAULT NULL)
RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $function$
  SELECT COALESCE(SUM((metadata->>'from_rollover')::int), 0)::int
  FROM credit_ledger
  WHERE user_id = p_user_id
    AND reason = 'debit'
    AND metadata ? 'from_rollover'
    AND (p_since IS NULL OR created_at >= p_since);
$function$;

GRANT EXECUTE ON FUNCTION public.purchased_rollover_spent(uuid, timestamptz) TO authenticated;
