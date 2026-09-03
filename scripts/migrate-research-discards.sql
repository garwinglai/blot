-- ============================================================================
-- Research: record what the funnel throws away, and name a finding it could not
-- ============================================================================
--
-- Two check constraints are widened. Nothing is dropped, no data moves, and
-- every existing row still satisfies both afterwards.
--
-- WHY:
--
-- 1. competitor_research_brands.discard_reason has existed since the schema was
--    normalized and has NEVER BEEN WRITTEN. 34 brand rows, every one 'kept'.
--    Meanwhile a live run kept 1 advertiser out of 71 and left no record of the
--    other 70, so the single most important question about this feature — what
--    is it discarding? — could not be asked of the database at all.
--
--    The seven values on the column were written from what we imagined the
--    gates would find, before the gates existed. The pipeline actually drops
--    advertisers at six places, and only one of them ('off_topic') has a motive
--    that vocabulary can name. The rest are stages: which filter, which judge.
--
-- 2. A run whose every ad is under 90 days old reported "27 new ads in 90 days,
--    27 of 27" as its cadence finding. Arithmetically true, and it says only
--    that everything we could see is recent. What it MEANT is that nothing in
--    the set has survived a fatigue cycle, which is a durability fact and the
--    strongest thing on that page. It needs its own kind so campaign planning
--    can tell "they ship fast" from "nothing here is proven".
--
-- Safe to re-run.
-- ============================================================================

begin;

-- ─── 1. discard_reason: the stages the engine actually has ──────────────────
alter table competitor_research_brands
  drop constraint if exists competitor_research_brands_discard_reason_check;

alter table competitor_research_brands
  add constraint competitor_research_brands_discard_reason_check
  check (discard_reason = any (array[
    -- Stages, in the order the engine reaches them.
    'funnel',          -- ads point at a shortener, quiz host or link-in-bio
    'not_offered',     -- shortlist truncated before the pick was shown them
    'not_picked',      -- the pick saw them and chose others
    'off_topic',       -- their ads do not mention what we searched for
    'vision_reject',   -- the creative gate said these are not selling the thing
    'read_reject',     -- the copy gate said this is not a peer
    -- Kept from the original vocabulary. Nothing writes these today; they are
    -- the motives a future gate could name, and dropping them would break any
    -- row backfilled by hand.
    'marketplace', 'single_ad', 'foreign', 'advertorial', 'recruitment', 'self'
  ]));

-- ─── 2. findings.kind: durability is not cadence ────────────────────────────
alter table competitor_research_findings
  drop constraint if exists competitor_research_findings_kind_check;

alter table competitor_research_findings
  add constraint competitor_research_findings_kind_check
  check (kind = any (array[
    'format_gap',
    'offer_gap',
    'proven_pattern',
    'angle_crowded',
    'angle_single',
    'cadence',
    'durability_gap',  -- NEW: nothing in the set has run past 90 days
    'sample_limit'
  ]));

-- ─── 3. read the discard funnel without writing the join every time ────────
--
-- ⚠️ security_invoker, LIKE competitor_research_market. A view defaults to
-- running as its definer and would read straight past RLS on the table beneath.
drop view if exists competitor_research_funnel;

create view competitor_research_funnel
with (security_invoker = on) as
select
  b.run_id,
  b.user_id,
  r.created_at,
  r.subject,
  coalesce(b.discard_reason, 'kept') as stage,
  count(*) as advertisers,
  sum(b.live_ad_count) as ads_they_run,
  array_agg(b.page_name order by b.live_ad_count desc) as pages
from competitor_research_brands b
join competitor_research_runs r on r.id = b.run_id
group by b.run_id, b.user_id, r.created_at, r.subject, coalesce(b.discard_reason, 'kept');

commit;

-- ─── verify ────────────────────────────────────────────────────────────────
-- select conname, pg_get_constraintdef(oid)
-- from pg_constraint
-- where conname in ('competitor_research_brands_discard_reason_check',
--                   'competitor_research_findings_kind_check');
--
-- After the next run, the whole funnel in one query:
-- select stage, advertisers, ads_they_run from competitor_research_funnel
-- where run_id = '<id>' order by advertisers desc;
