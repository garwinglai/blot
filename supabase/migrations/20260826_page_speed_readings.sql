-- How fast each landing page loads, measured once and reused everywhere.
--
-- A cold Lighthouse pass takes 17-35 seconds (measured: 17.6, 18.6, 20.1, 23.1,
-- 26.3, 29.9, 30.3, 34.5). Nobody waits that long for a page-load number, which
-- is why speed only ever surfaced in the one place a long wait was tolerable —
-- the Analyze report — and even there it missed roughly half the time.
--
-- ⚠️ GOOGLE'S OWN CACHE IS NOT A SUBSTITUTE FOR THIS TABLE. Back-to-back calls
-- return in under 200ms, which looks like durable caching and is not: probed at
-- 60s, 120s, 300s and 600s after a cold run, every single one paid full price
-- again. An in-process cache does not survive across serverless instances, so a
-- row is the only warm path that actually holds.
--
-- Keyed by URL, NOT by user: a page's load time is a fact about the page. Two
-- campaigns pointing at the same destination should not measure it twice, and a
-- reading taken during planning is the same reading Analyze wants an hour later.
create table if not exists public.page_speed_readings (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  -- 'mobile' or 'desktop'. Mobile is what we read: it is where the ad traffic is
  -- and where a slow page actually costs money.
  strategy text not null default 'mobile',
  metrics jsonb not null,
  -- ⚠️ THE PREVIOUS READING IS THE WHOLE PAYOFF, NOT A NICETY. The point of
  -- telling someone their page is slow is that they go and fix it. Without the
  -- reading it replaced, the report can only say "2.1s" — with it, the report can
  -- say "was 7.2s, now 2.1s, that is your fix landing", which is the moment the
  -- feature earns itself.
  previous_metrics jsonb,
  previous_measured_at timestamptz,
  measured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (url, strategy)
);

comment on table public.page_speed_readings is
  'Read-through cache of Google PageSpeed Insights results, keyed by URL. Written only by the service role via src/services/analysis/pageSpeedCache.js. Stale rows are served immediately and refreshed in the background; an explicit Reanalyze forces a fresh measurement.';

-- Every read is "the current reading for this URL", which the unique constraint
-- above already indexes. The only other access pattern is finding stale rows.
create index if not exists page_speed_readings_measured_at
  on public.page_speed_readings (measured_at desc);

-- ⚠️ RLS ON WITH NO POLICIES, DELIBERATELY. This table is global rather than
-- user-scoped, so an `authenticated` read policy would let any signed-in user
-- probe whether an arbitrary URL had been measured. Nothing client-side needs it:
-- every reader is server-side and goes through the cache module, which holds its
-- own service-role client. Service role bypasses RLS, so no policy is required
-- for the code that legitimately touches this.
alter table public.page_speed_readings enable row level security;
