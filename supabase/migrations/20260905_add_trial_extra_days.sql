-- ============================================================
-- trial_grants.trial_extra_days — comped trial days, kept SEPARATE from the clock.
--
-- Lets an admin hand one account extra free days without touching when their
-- trial began. `trialEndsAt` becomes `trial_started_at + (7 + trial_extra_days)`.
--
-- ⚠️ THIS COLUMN EXISTS SO `trial_started_at` CAN STOP MOVING. The obvious
-- implementation of "give them 5 more days" is `UPDATE trial_started_at = ... +
-- interval '5 days'`, which needs no migration at all. It was rejected on
-- purpose, twice over:
--
--   1. It destroys the only durable first-contact date we hold for a person
--      whose ACCOUNT is gone. `auth.users.created_at` is the real signup record
--      for a live account, but 3 of the 11 rows in this table have no auth.users
--      row anymore — that outliving is the entire point of the table — and for
--      those people `trial_started_at` was the last usable date. `created_at` on
--      this table is NOT a substitute: all 8 rows seeded by
--      migrate-trial-grants.sql carry the migration's own timestamp
--      (2026-09-01 05:37:28) while those people really signed up Aug 10-26.
--
--   2. It makes an extended trial indistinguishable from a normal one. After the
--      update, "7-day trial started Sep 1" and "7-day trial started Aug 27 plus
--      5 comped days" are the same two columns with the same two values. The
--      comp is the thing you want to audit, and moving the date is exactly what
--      erases it.
--
-- ⚠️ `trial_started_at` IS NOW GENUINELY WRITE-ONCE, WHICH IT ONLY CLAIMED TO BE
-- BEFORE. Its own comment in migrate-trial-grants.sql promised "written once and
-- never moved", but scripts/trial-clock.mjs updates it directly and production
-- already carries one moved row (homitage21@gmail.com: started 09-01 23:17 on a
-- row created 09-01 05:37). trial-clock is QA tooling and stays as it is — the
-- rule is that PRODUCT code never moves that column, and the admin extension
-- path in particular must write here instead.
--
-- ⚠️ CUMULATIVE, NOT A CEILING. Two grants of 3 days leave 6 in this column, so
-- the admin UI reads it as a running total ("7 days + 6 comped"). Negative
-- values are allowed so a mistaken grant can be taken back; lib/billing/trial.js
-- floors the TOTAL trial length at 0 rather than constraining the column, so
-- "-99" shortens the trial to nothing instead of producing a negative window.
--
-- ⚠️ DOES NOT REOPEN THE RE-TRIAL LOOPHOLE. The row is still keyed on the
-- normalized email with no FK to auth.users, and startTrial still refuses to
-- overwrite it. A returning person resumes the remainder of their original
-- window, comped days included — which is the correct answer, because the comp
-- was given to the person, not to the account.
--
-- Safe to re-run.
-- ============================================================

BEGIN;

ALTER TABLE public.trial_grants
  ADD COLUMN IF NOT EXISTS trial_extra_days integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.trial_grants.trial_extra_days IS
  'Comped trial days on top of the standard 7, granted by an admin. Cumulative, '
  'may be negative to undo a grant. Kept separate from trial_started_at so that '
  'column stays write-once and an extended trial stays distinguishable from a '
  'normal one. Total length is floored at 0 in lib/billing/trial.js, not here.';

COMMIT;

-- Expect every existing row at 0, and days_left unchanged from before this ran.
SELECT email_normalized,
       trial_started_at,
       trial_extra_days,
       CEIL(
         EXTRACT(EPOCH FROM (
           trial_started_at + make_interval(days => 7 + trial_extra_days) - now()
         )) / 86400
       ) AS days_left
FROM public.trial_grants
ORDER BY trial_started_at DESC;
