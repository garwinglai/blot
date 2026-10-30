-- Drop the launch photocopy: creative_experiments + generated_ads.
--
-- The launch used to copy a plan's draft ads into these two tables, read them back, and leave
-- them behind; every later reader that looked at the drafts and the copies saw each launched ad
-- twice. Since 8b90bb9e / 8832e13d (2026-10-28) the launch builds its rows in memory, what ran
-- on Meta lives in meta_ads + meta_ad_versions, and a plan's ads live in ad_creatives. Nothing in
-- the app has read or written these tables since; the newest row is 2026-09-23.
--
-- All 14 launched ads were moved into meta_ads (scripts/backfill-meta-ads, run 2026-10-29). The
-- 33 rows (17 generated_ads, 16 creative_experiments) were backed up to
-- blot-backups/2026-10-29-old-ad-tables.json before this ran.
--
-- ⚠️ PLAIN DROP, NOT CASCADE. If anything still depends on either table (a view, a function, a
-- foreign key made by hand in the dashboard), Postgres refuses and nothing is dropped, rather
-- than taking that dependent down with it. ad_outcomes, the one table whose migration pointed at
-- generated_ads, was never created on this database.
--
-- generated_ads first: it points at creative_experiments (experiment_id).
begin;
drop table public.generated_ads;
drop table public.creative_experiments;
commit;
