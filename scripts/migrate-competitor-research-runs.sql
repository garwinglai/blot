-- Competitor research runs — one row per research Blot ran for an owner.
--
-- Modelled on landing_page_audits, which answers the same shape of question:
-- an expensive analysis the owner triggers, keeps, and comes back to. Same RLS
-- (own rows only), same user_id + created_at index, same "findings live in
-- jsonb" storage. The payload columns mirror what onboarding_leads.competitors
-- already stores, so the pre-signup run and a signed-in run are one shape and
-- one renderer.
--
-- ⚠️ subject_key IS WHAT MAKES A SECOND RUN WORTH MORE THAN THE FIRST. Runs on
-- the same subject stack into a thread, which is what lets a December run open
-- with "since October: they killed the price angle and launched 11 on
-- durability". A snapshot is table stakes; the diff is the product. Without a
-- stable key each run is an island and that comparison can never be drawn.
--
-- ⚠️ product_id IS NULLABLE AND THAT IS NOT LAZINESS. A run can be about one
-- product ("cooling mats") or about the whole business, and forcing a product
-- would make the second case lie. When it IS set, it is the anchor that carries
-- research into campaign planning later.

create table if not exists public.competitor_research_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,

  -- What this run was about.
  product_id uuid references public.products(id) on delete set null,
  subject text not null,
  subject_key text not null,

  -- What the owner asked for. named_competitors is the comma-pill input after
  -- each name resolved to a real advertiser: [{ page_id, page_name }]. Empty
  -- means "find the market for me" rather than "look at these".
  named_competitors jsonb not null default '[]'::jsonb,
  country text not null default 'US',

  -- How the run went. `thin` is a first-class outcome, not a failure: a category
  -- with too few real advertisers must say so rather than pad the set out with
  -- whatever the search returned.
  status text not null default 'ok',
  error text,
  keywords jsonb not null default '[]'::jsonb,

  -- The findings. Same keys researchCompetitors already returns.
  brands jsonb not null default '[]'::jsonb,
  market jsonb,
  read text,
  winners jsonb not null default '[]'::jsonb,

  -- Where the run came from. 'onboarding' rows are written by claimLead at
  -- signup from work already paid for before the account existed.
  source text not null default 'panel',

  created_at timestamptz not null default now()
);

alter table public.competitor_research_runs enable row level security;

create policy "Users read own competitor research"
  on public.competitor_research_runs for select
  using (auth.uid() = user_id);

create policy "Users insert own competitor research"
  on public.competitor_research_runs for insert
  with check (auth.uid() = user_id);

create policy "Users update own competitor research"
  on public.competitor_research_runs for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own competitor research"
  on public.competitor_research_runs for delete
  using (auth.uid() = user_id);

-- The history list: newest first, for one owner.
create index if not exists idx_competitor_research_user_created
  on public.competitor_research_runs (user_id, created_at desc);

-- The thread: every run on one subject, newest first. This is the index the
-- "what changed since last time" read runs on.
create index if not exists idx_competitor_research_user_subject
  on public.competitor_research_runs (user_id, subject_key, created_at desc);
