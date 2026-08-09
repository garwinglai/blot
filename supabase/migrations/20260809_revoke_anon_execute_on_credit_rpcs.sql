-- Take the credit and usage RPCs away from the browser key.
--
-- These are SECURITY DEFINER functions, so they run as their owner and RLS does
-- not apply to them. Each takes `p_user_id` as an ARGUMENT rather than reading
-- auth.uid(), and each had EXECUTE granted to `anon` and `authenticated`. That
-- combination means anyone holding NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY — which
-- ships in the browser bundle, by design — could POST to /rest/v1/rpc/ and act
-- on ANY user id they know.
--
-- For debit_credits that is: drain another account's credits, and write a false
-- 'debit' row into credit_ledger that the victim then sees in their billing
-- history. It cannot mint credits (the function returns early on p_amount <= 0),
-- so the exposure is destructive and audit-corrupting, not self-enriching.
--
-- Safety: `service_role` keeps EXECUTE on all three, and every caller in the app
-- goes through createAdminClient() (the secret key), so nothing legitimate loses
-- access. Verified call-site by call-site: all seven debit_credits calls live in
-- src/lib/billing/credits.js and all seven use the admin client.
-- increment_daily_usage and get_daily_usage have no callers at all.
--
-- grant_credits is the shape to copy — it was already `service_role` only.
--
-- NOT touched, deliberately:
--   handle_new_user()      — returns `trigger`, so PostgREST never exposes it.
--                            Revoking buys nothing and risks the signup trigger.
--   is_current_user_admin() / is_current_user_owner()
--                          — no arguments, they read auth.uid(), and RLS policies
--                            call them. `authenticated` MUST keep EXECUTE or
--                            admin reads (e.g. the waitlist) stop working.

BEGIN;

REVOKE EXECUTE ON FUNCTION public.debit_credits(uuid, integer, text, text, numeric, jsonb)
  FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.increment_daily_usage(uuid, integer, date)
  FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.get_daily_usage(uuid, date)
  FROM PUBLIC, anon, authenticated;

COMMIT;
