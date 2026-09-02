-- ════════════════════════════════════════════════════════════════════════════
-- Competitor research: normalize the jsonb payload into real tables.
--
-- ADDITIVE AND RE-RUNNABLE. Nothing is dropped and no existing column changes
-- meaning, so the app keeps reading `brands` / `keywords` / `winners` / `market`
-- exactly as it does today. Every statement is `if not exists` or
-- `on conflict do nothing`, so running this twice is a no-op.
--
-- Dropping the four jsonb columns is a SEPARATE migration, run only after the
-- code reads rows and has soaked. That is what makes this reversible.
--
-- Measured against live data before writing: 18 runs, 42 brands, 184 ads.
--   · (run_id, meta_ad_id) is unique across all 184 ads
--   · every brand carries a page_id
--   · ad_creative_bodies is length 1 in 184/184, so `body` is text, not text[]
--   · media_type is exactly video|image|carousel
--   · every ad_delivery_start_time casts to a date
-- ════════════════════════════════════════════════════════════════════════════


-- ── 1. Counters on the run ──────────────────────────────────────────────────
-- Denormalized on purpose: the history list is hit on every panel open and must
-- not join. Everything else is derived by the view at the bottom.

alter table competitor_research_runs
  add column if not exists brand_count integer not null default 0,
  add column if not exists ad_count    integer not null default 0,
  -- For the latency work. Null on every historical row, which is honest.
  add column if not exists duration_ms integer;


-- ── 2. Search terms ─────────────────────────────────────────────────────────
-- One row per term actually searched, so per-term yield becomes measurable and
-- the report header can show what was tried.

create table if not exists competitor_research_terms (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid not null references competitor_research_runs(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  term         text not null check (length(term) between 1 and 200),
  -- Nullable because historical rows genuinely do not record which round they
  -- came from. Fabricating a 1 would be worse than admitting the gap.
  round        smallint check (round between 1 and 5),
  source       text not null default 'unknown'
                 check (source in ('model', 'owner', 'fallback', 'unknown')),
  ads_returned integer not null default 0 check (ads_returned >= 0),
  position     smallint not null default 0,
  created_at   timestamptz not null default now(),
  unique (run_id, term)
);

create index if not exists idx_research_terms_run  on competitor_research_terms (run_id);
create index if not exists idx_research_terms_user on competitor_research_terms (user_id, term);


-- ── 3. Advertisers ──────────────────────────────────────────────────────────
-- One row per advertiser the run considered, KEPT OR DISCARDED. Keeping the
-- discards is what makes the pick auditable and lets gate quality be measured
-- over time, which is worth more than the UI slot it lost.

create table if not exists competitor_research_brands (
  id             uuid primary key default gen_random_uuid(),
  run_id         uuid not null references competitor_research_runs(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  page_id        text not null,
  page_name      text not null,
  link_domain    text,
  page_url       text,
  status         text not null default 'kept' check (status in ('kept', 'discarded')),
  discard_reason text check (discard_reason in
                   ('marketplace', 'single_ad', 'foreign', 'off_topic',
                    'advertorial', 'recruitment', 'self')),
  peer_class     text check (peer_class in ('peer', 'category_leader')),
  found_by_term  text,
  -- The whole library, not the displayed slice.
  live_ad_count  integer not null default 0 check (live_ad_count >= 0),
  position       smallint not null default 0,
  created_at     timestamptz not null default now(),
  -- A discard must say why, and a keeper must not carry a reason.
  constraint research_brand_discard_reason
    check ((status = 'discarded') = (discard_reason is not null)),
  unique (run_id, page_id)
);

create index if not exists idx_research_brands_run  on competitor_research_brands (run_id, position);
-- "Which rivals keep reappearing for this owner" — impossible against jsonb.
create index if not exists idx_research_brands_user on competitor_research_brands (user_id, page_id);


-- ── 4. Ads ──────────────────────────────────────────────────────────────────
-- EVERY fetched ad, with `displayed` flagging the slice the report shows.
-- Storing only the shown five is what currently destroys the launch dates the
-- timeline needs to show creative cadence.

create table if not exists competitor_research_ads (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid not null references competitor_research_runs(id) on delete cascade,
  brand_id     uuid not null references competitor_research_brands(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  meta_ad_id   text not null,
  -- A DATE, never a timestamptz. Meta publishes a day; every stored value is
  -- midnight Pacific wearing a UTC suffix. `current_date - started_on` is then
  -- the run length, with no timezone rendering bug available.
  started_on   date not null,
  is_active    boolean not null default true,
  media_type   text not null check (media_type in ('video', 'image', 'carousel')),
  variations   integer check (variations is null or variations >= 0),
  body         text,
  headline     text,
  cta_text     text,
  link_domain  text,
  link_url     text,
  snapshot_url text,
  thumb_url    text,
  -- What deletion walks. A blob whose path we did not keep is an orphan forever.
  thumb_path   text,
  video_url    text,
  platforms    text[] not null default '{}',
  angle        text,
  hook         text,
  offer        text,
  displayed    boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (run_id, meta_ad_id)
);

create index if not exists idx_research_ads_brand
  on competitor_research_ads (brand_id, started_on);
create index if not exists idx_research_ads_run_shown
  on competitor_research_ads (run_id) where displayed;
-- Category-wide angle questions across every run this owner has ever paid for.
create index if not exists idx_research_ads_user_angle
  on competitor_research_ads (user_id, angle) where angle is not null;


-- ── 5. Findings ─────────────────────────────────────────────────────────────
-- The campaign-planning contract. `evidence_kind` makes the counted-versus-read
-- distinction a database fact rather than a UI convention, so a planner can
-- weight arithmetic differently from judgement without re-deriving anything.

create table if not exists competitor_research_findings (
  id            uuid primary key default gen_random_uuid(),
  run_id        uuid not null references competitor_research_runs(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  kind          text not null check (kind in
                  ('format_gap', 'offer_gap', 'proven_pattern', 'angle_crowded',
                   'angle_single', 'cadence', 'sample_limit')),
  evidence_kind text not null check (evidence_kind in ('counted', 'read')),
  label         text not null check (length(label) between 1 and 300),
  detail        text,
  -- What this business should do about it. Walled from the pre-signup payload
  -- the same way `winners.applies_to` is today.
  applies_to    text,
  numerator     integer,
  denominator   integer,
  brand_id      uuid references competitor_research_brands(id) on delete set null,
  position      smallint not null default 0,
  created_at    timestamptz not null default now(),
  -- A counted finding shows its arithmetic; a read does not get to pretend.
  constraint research_finding_counted_has_math
    check (evidence_kind <> 'counted' or (numerator is not null and denominator is not null))
);

create index if not exists idx_research_findings_run on competitor_research_findings (run_id, position);


-- ── 6. Row level security ───────────────────────────────────────────────────
-- user_id is denormalized onto every child so each policy is a column compare
-- rather than a subquery join. Same four-policy shape as the parent table.

alter table competitor_research_terms    enable row level security;
alter table competitor_research_brands   enable row level security;
alter table competitor_research_ads      enable row level security;
alter table competitor_research_findings enable row level security;

do $$
declare t text;
begin
  foreach t in array array[
    'competitor_research_terms',
    'competitor_research_brands',
    'competitor_research_ads',
    'competitor_research_findings'
  ] loop
    execute format('drop policy if exists "read own %1$s" on %1$I', t);
    execute format('drop policy if exists "insert own %1$s" on %1$I', t);
    execute format('drop policy if exists "update own %1$s" on %1$I', t);
    execute format('drop policy if exists "delete own %1$s" on %1$I', t);

    execute format('create policy "read own %1$s"   on %1$I for select using (auth.uid() = user_id)', t);
    execute format('create policy "insert own %1$s" on %1$I for insert with check (auth.uid() = user_id)', t);
    execute format('create policy "update own %1$s" on %1$I for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "delete own %1$s" on %1$I for delete using (auth.uid() = user_id)', t);

    execute format('grant select, insert, update, delete on %1$I to authenticated', t);
  end loop;
end $$;


-- ── 7. Backfill ─────────────────────────────────────────────────────────────
-- 18 runs / 42 brands / 184 ads. Instant, and safe to re-run.

-- 7a. Terms. Round and source are unknown for historical rows and stay null /
--     'unknown' rather than being invented.
insert into competitor_research_terms (run_id, user_id, term, position)
select r.id, r.user_id, t.term, (t.ord - 1)::smallint
from competitor_research_runs r
cross join lateral jsonb_array_elements_text(coalesce(r.keywords, '[]'::jsonb))
  with ordinality as t(term, ord)
where nullif(trim(t.term), '') is not null
on conflict (run_id, term) do nothing;

-- 7b. Brands. Everything currently stored survived the gates, so all are 'kept'.
insert into competitor_research_brands
  (run_id, user_id, page_id, page_name, link_domain, page_url, status, live_ad_count, position)
select
  r.id,
  r.user_id,
  b.elem ->> 'page_id',
  b.elem ->> 'page_name',
  lower(nullif(trim(b.elem ->> 'link_domain'), '')),
  nullif(trim(b.elem ->> 'page_url'), ''),
  'kept',
  coalesce((b.elem ->> 'ad_count')::int, 0),
  (b.ord - 1)::smallint
from competitor_research_runs r
cross join lateral jsonb_array_elements(coalesce(r.brands, '[]'::jsonb))
  with ordinality as b(elem, ord)
where b.elem ->> 'page_id' is not null
  and nullif(trim(b.elem ->> 'page_name'), '') is not null
on conflict (run_id, page_id) do nothing;

-- 7c. Ads. Every stored ad was part of the displayed slice, so displayed = true.
--     link_domain is lowercased: it arrives from the provider in caps (173 of
--     184 rows), while the brand-level copy was already normalized.
insert into competitor_research_ads (
  run_id, brand_id, user_id, meta_ad_id, started_on, is_active, media_type,
  variations, body, headline, cta_text, link_domain, link_url, snapshot_url,
  thumb_url, thumb_path, video_url, platforms, angle, hook, offer, displayed
)
select
  r.id,
  cb.id,
  r.user_id,
  ad.elem ->> 'id',
  (ad.elem ->> 'ad_delivery_start_time')::date,
  coalesce((ad.elem ->> 'is_active')::boolean, true),
  ad.elem ->> 'media_type',
  (ad.elem ->> 'variations')::int,
  nullif(trim(ad.elem -> 'ad_creative_bodies' ->> 0), ''),
  nullif(trim(ad.elem -> 'ad_creative_link_titles' ->> 0), ''),
  nullif(trim(ad.elem ->> 'cta_text'), ''),
  lower(nullif(trim(ad.elem ->> 'link_domain'), '')),
  nullif(trim(ad.elem ->> 'link_url'), ''),
  nullif(trim(ad.elem ->> 'ad_snapshot_url'), ''),
  nullif(trim(ad.elem ->> 'creative_thumb_url'), ''),
  nullif(trim(ad.elem ->> 'creative_thumb_path'), ''),
  nullif(trim(ad.elem ->> 'creative_video_url'), ''),
  coalesce(
    array(select jsonb_array_elements_text(ad.elem -> 'publisher_platforms')),
    '{}'::text[]
  ),
  nullif(trim(ad.elem ->> 'angle'), ''),
  nullif(trim(ad.elem ->> 'hook'), ''),
  nullif(trim(ad.elem ->> 'offer'), ''),
  true
from competitor_research_runs r
cross join lateral jsonb_array_elements(coalesce(r.brands, '[]'::jsonb)) as b(elem)
cross join lateral jsonb_array_elements(coalesce(b.elem -> 'ads', '[]'::jsonb)) as ad(elem)
join competitor_research_brands cb
  on cb.run_id = r.id and cb.page_id = b.elem ->> 'page_id'
where ad.elem ->> 'id' is not null
  and (ad.elem ->> 'ad_delivery_start_time') ~ '^\d{4}-\d{2}-\d{2}'
  and (ad.elem ->> 'media_type') in ('video', 'image', 'carousel')
on conflict (run_id, meta_ad_id) do nothing;

-- 7d. Findings, from `winners`. These were always a model's read of a pattern,
--     never a count, so they backfill as evidence_kind = 'read'.
insert into competitor_research_findings
  (run_id, user_id, kind, evidence_kind, label, detail, applies_to, position)
select
  r.id,
  r.user_id,
  'proven_pattern',
  'read',
  left(trim(w.elem ->> 'pattern'), 300),
  nullif(trim(w.elem ->> 'why'), ''),
  nullif(trim(w.elem ->> 'applies_to'), ''),
  (w.ord - 1)::smallint
from competitor_research_runs r
cross join lateral jsonb_array_elements(coalesce(r.winners, '[]'::jsonb))
  with ordinality as w(elem, ord)
where nullif(trim(w.elem ->> 'pattern'), '') is not null
  and not exists (
    select 1 from competitor_research_findings f
    where f.run_id = r.id and f.kind = 'proven_pattern' and f.position = (w.ord - 1)::smallint
  );

-- 7e. Counters.
update competitor_research_runs r set
  brand_count = coalesce(k.brands, 0),
  ad_count    = coalesce(k.ads, 0)
from (
  select b.run_id,
         count(*) filter (where b.status = 'kept') as brands,
         (select count(*) from competitor_research_ads a where a.run_id = b.run_id) as ads
  from competitor_research_brands b
  group by b.run_id
) k
where k.run_id = r.id;


-- ── 8. Market stats as a view ───────────────────────────────────────────────
-- Derived, never stored, so the numbers cannot go stale and the 90-day
-- durability bar becomes retroactive if it is ever retuned.
--
-- security_invoker = on is REQUIRED. A Postgres view defaults to running as its
-- definer, which would read straight past the RLS on the tables underneath it.

-- ⚠️ AGGREGATED IN TWO CTEs, NOT ONE JOINED GROUP BY, AND THAT IS A BUG FIX.
-- Joining brands to ads and then summing live_ad_count multiplies each brand's
-- library size by its ad count: a 3-rival run reported 99 live ads instead of
-- 21. Brand-level totals and ad-level totals are different grains and have to
-- be aggregated apart, then joined.
--
-- `live`     = live ads across the kept rivals' FULL libraries. Matches what the
--              old market blob reported.
-- `ads_read` = how many of those we actually stored and can show. Lower than
--              `live` until the engine stops discarding the unshown ads, and the
--              durability and format counts below are over THIS sample, which is
--              biased toward long runners.
drop view if exists competitor_research_market;

create view competitor_research_market
with (security_invoker = on) as
with brand_totals as (
  select run_id, user_id,
         count(*)                        as brands,
         coalesce(sum(live_ad_count), 0) as live
  from competitor_research_brands
  where status = 'kept'
  group by run_id, user_id
),
ad_totals as (
  select a.run_id,
         count(*)                                                              as ads_read,
         count(*) filter (where current_date - a.started_on >= 90)             as proven,
         count(*) filter (where current_date - a.started_on between 30 and 89) as building,
         count(*) filter (where current_date - a.started_on < 30)              as testing,
         count(*) filter (where a.media_type = 'video')                        as video,
         count(*) filter (where a.media_type = 'image')                        as image,
         count(*) filter (where a.media_type = 'carousel')                     as carousel,
         count(*) filter (where a.offer is not null)                           as with_offer,
         coalesce(sum(a.variations), 0)                                        as variations,
         max(current_date - a.started_on)                                      as longest_days,
         -- Parenthesised, or the ::int binds to the ORDER BY and this fails to
         -- parse. Cast to double first: percentile_cont wants one.
         (percentile_cont(0.5) within group (
            order by (current_date - a.started_on)::double precision))::int    as median_days
  from competitor_research_ads a
  join competitor_research_brands b on b.id = a.brand_id and b.status = 'kept'
  group by a.run_id
)
select
  bt.run_id,
  bt.user_id,
  bt.brands,
  bt.live,
  coalesce(t.ads_read, 0)   as ads_read,
  coalesce(t.proven, 0)     as proven,
  coalesce(t.building, 0)   as building,
  coalesce(t.testing, 0)    as testing,
  coalesce(t.video, 0)      as video,
  coalesce(t.image, 0)      as image,
  coalesce(t.carousel, 0)   as carousel,
  coalesce(t.with_offer, 0) as with_offer,
  coalesce(t.variations, 0) as variations,
  t.longest_days,
  t.median_days
from brand_totals bt
left join ad_totals t on t.run_id = bt.run_id;

grant select on competitor_research_market to authenticated;


-- ── 9. Verification ─────────────────────────────────────────────────────────
-- Expected against today's data: 18 runs, 42 terms, 42 brands, 184 ads,
-- 40 findings, and zero rows in every drift check.

select 'runs'     as t, count(*) from competitor_research_runs
union all select 'terms',    count(*) from competitor_research_terms
union all select 'brands',   count(*) from competitor_research_brands
union all select 'ads',      count(*) from competitor_research_ads
union all select 'findings', count(*) from competitor_research_findings;

-- Every ad in the jsonb landed as a row, and vice versa.
select 'ads missing from rows' as check, count(*) as rows_wrong
from (
  select r.id, ad.elem ->> 'id' as meta_ad_id
  from competitor_research_runs r
  cross join lateral jsonb_array_elements(coalesce(r.brands, '[]'::jsonb)) as b(elem)
  cross join lateral jsonb_array_elements(coalesce(b.elem -> 'ads', '[]'::jsonb)) as ad(elem)
) src
where not exists (
  select 1 from competitor_research_ads a
  where a.run_id = src.id and a.meta_ad_id = src.meta_ad_id
)
union all
select 'counters disagree', count(*)
from competitor_research_runs r
where r.ad_count <> (select count(*) from competitor_research_ads a where a.run_id = r.id)
union all
select 'view disagrees with stored market', count(*)
from competitor_research_runs r
join competitor_research_market m on m.run_id = r.id
where r.market is not null
  and (r.market ->> 'brands')::int is distinct from m.brands::int;
