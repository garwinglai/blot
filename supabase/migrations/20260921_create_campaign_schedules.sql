-- ============================================================
-- campaign_schedules — "watch this campaign for me and report every morning."
--
-- One row per schedule the owner creates in Settings > Scheduler. A schedule
-- re-runs the EXISTING report (services/analysis/onDemand/analyzeCampaign) on a
-- cadence and points the owner at it. It never executes anything on Meta:
-- recommendations still land in lifecycle_actions and still wait for a human.
--
-- ⚠️ THE CRON'S ONLY QUESTION IS `next_run_at <= now()`. Cadence, weekday, hour
-- and timezone describe what the owner PICKED; next_run_at is that intent already
-- resolved to a UTC instant. Storing only the parts would mean the sweeper
-- re-deriving 3 fields x every schedule x every 5 minutes, in a timezone it would
-- have to get right each time. The instant is computed once, on write and after
-- every run, by one function (nextRunAt in lib/scheduler).
--
-- ⚠️ TIMEZONE IS CAPTURED FROM THE BROWSER AT CREATE TIME and stored per
-- SCHEDULE, not per user. We store a user's zone nowhere else — it is read
-- per-request from Intl and thrown away — and a schedule that silently moved
-- because someone opened the app in another country would be worse than one that
-- keeps the hour it was set in. The modal shows the zone it captured.
--
-- ⚠️ day_of_month CAPS AT 28 deliberately. 29-31 does not exist every month, and
-- "the 31st" silently becoming "the 28th" four times a year is a report the owner
-- thinks they scheduled and never got.
--
-- No unique constraint on (user_id, campaign_entity_id): two schedules on one
-- campaign is allowed on purpose (owner's call, no cap).
--
-- Both FKs CASCADE, which also keeps account deletion safe — see
-- 20260903_fix_account_delete_cascade.sql. A NO ACTION FK here would abort
-- `DELETE FROM auth.users` depending on constraint creation order.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.campaign_schedules (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- The campaign ENTITY (campaigns.id), not the Meta id. The Meta id is resolved
  -- at run time from this row, so a re-push that changes it can't strand a
  -- schedule, and deleting the campaign takes its schedules with it.
  campaign_entity_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,

  -- The owner's own label for this watch ("Morning check on the Q4 push").
  name               TEXT NOT NULL,

  cadence            TEXT NOT NULL CHECK (cadence IN ('daily', 'weekly', 'monthly')),
  -- Weekly only. 0 = Sunday, matching JS getDay().
  weekday            SMALLINT CHECK (weekday BETWEEN 0 AND 6),
  -- Monthly only. See the 28 note above.
  day_of_month       SMALLINT CHECK (day_of_month BETWEEN 1 AND 28),
  -- Local wall-clock time in `timezone`. Half-hour granularity: the picker offers
  -- :00 and :30, and the sweeper runs every 5 minutes, so a report lands within
  -- a few minutes of the hour the owner chose.
  hour               SMALLINT NOT NULL DEFAULT 7 CHECK (hour BETWEEN 0 AND 23),
  minute             SMALLINT NOT NULL DEFAULT 0 CHECK (minute IN (0, 30)),
  timezone           TEXT NOT NULL DEFAULT 'UTC',

  -- Channels. Independent of business_profiles.email_preferences: those four
  -- toggles govern alerts Blot decides to send, this is a report the owner asked
  -- for by name, so it answers to its own switch.
  notify_in_app      BOOLEAN NOT NULL DEFAULT TRUE,
  notify_email       BOOLEAN NOT NULL DEFAULT TRUE,

  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  -- Why it stopped, when Blot stopped it rather than the owner. NULL means the
  -- owner paused it themselves (or it is running). The UI prints this, so a
  -- paused schedule always explains itself instead of just looking broken.
  paused_reason      TEXT CHECK (paused_reason IN (
                       'campaign_not_live', 'trial_ended', 'out_of_credits', 'meta_disconnected'
                     )),

  -- Resolved UTC instant of the next run. NULL = never runs (paused/inactive).
  next_run_at        TIMESTAMPTZ,
  -- Set when the sweeper takes this row, cleared when it finishes. A row claimed
  -- longer than the lease window is treated as abandoned (the function died) and
  -- may be re-claimed, so a crash costs one report, not the schedule.
  claimed_at         TIMESTAMPTZ,

  last_run_at        TIMESTAMPTZ,
  -- 'ok' | 'skipped' | 'failed'. Skipped is not a failure: no data yet, cooldown,
  -- campaign went quiet. The UI shows the last outcome so a schedule that has been
  -- silently failing for a week is visible without opening logs.
  last_run_status    TEXT CHECK (last_run_status IN ('ok', 'skipped', 'failed')),
  last_error         TEXT,

  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- A cadence without the part that makes it meanable is a schedule nobody can
  -- resolve to an instant. Enforced here so no writer can create one.
  CONSTRAINT campaign_schedules_cadence_shape CHECK (
    (cadence = 'daily'   AND weekday IS NULL     AND day_of_month IS NULL) OR
    (cadence = 'weekly'  AND weekday IS NOT NULL AND day_of_month IS NULL) OR
    (cadence = 'monthly' AND weekday IS NULL     AND day_of_month IS NOT NULL)
  )
);

-- The sweeper's only query: due, active, unclaimed. Partial, because inactive
-- schedules are dead weight in the index the cron hits every 5 minutes.
CREATE INDEX IF NOT EXISTS idx_campaign_schedules_due
  ON public.campaign_schedules (next_run_at)
  WHERE is_active AND next_run_at IS NOT NULL;

-- The Settings tab's list.
CREATE INDEX IF NOT EXISTS idx_campaign_schedules_user
  ON public.campaign_schedules (user_id, created_at DESC);

-- "Does this campaign already have a watch on it?" — asked by the campaign
-- surface and by the auto-pause sweep when a campaign leaves live.
CREATE INDEX IF NOT EXISTS idx_campaign_schedules_campaign
  ON public.campaign_schedules (campaign_entity_id);

ALTER TABLE public.campaign_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own campaign schedules" ON public.campaign_schedules;
CREATE POLICY "Users read own campaign schedules"
  ON public.campaign_schedules FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own campaign schedules" ON public.campaign_schedules;
CREATE POLICY "Users insert own campaign schedules"
  ON public.campaign_schedules FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

-- UPDATE is a real user action here, unlike landing_page_audits: rename, pause,
-- unpause, change the time.
DROP POLICY IF EXISTS "Users update own campaign schedules" ON public.campaign_schedules;
CREATE POLICY "Users update own campaign schedules"
  ON public.campaign_schedules FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own campaign schedules" ON public.campaign_schedules;
CREATE POLICY "Users delete own campaign schedules"
  ON public.campaign_schedules FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

COMMENT ON TABLE public.campaign_schedules IS
  'Owner-created recurring campaign reports. Swept by /api/cron/run-campaign-schedules, which re-runs analyzeCampaign and sends a pointer notification/email. Never executes on Meta.';

COMMENT ON COLUMN public.campaign_schedules.next_run_at IS
  'Resolved UTC instant of the next run — the ONLY field the sweeper queries. Recomputed on write and after every run from cadence + hour + minute + timezone.';

COMMENT ON COLUMN public.campaign_schedules.timezone IS
  'IANA zone captured from the browser when the schedule was created. Per-schedule, not per-user: the hour the owner picked should not move because they travelled.';

COMMENT ON COLUMN public.campaign_schedules.claimed_at IS
  'Sweeper lease. Set when taken, cleared when done. A stale claim is re-claimable so a killed function costs one report, not the schedule.';

COMMENT ON COLUMN public.campaign_schedules.paused_reason IS
  'Why Blot stopped it (campaign left live, trial ended, out of credits, Meta disconnected). NULL when the owner paused it themselves.';

-- Down (manual):
--   DROP TABLE public.campaign_schedules;
