-- One row per ad that exists on Meta because Blot made it. Written by the launch
-- (plans/[id]/push) once Meta confirms each ad, and by "add a creative" from chat.
--
-- Replaces the launch photocopy (creative_experiments + generated_ads), which held each
-- launched ad a second time beside its draft and kept only the FIRST Meta ad id when one
-- creative launched into several ad sets.
--
-- Holds only facts Blot creates: which Meta ad, where it was placed, when, and which
-- draft creative it came from. It never stores what Meta owns (status, spend, delivery),
-- which is read live. The ad's content stays on its creative (plan_id + ad_index).
--
-- Every foreign key cascades or nulls itself: a NO ACTION key here would abort account
-- deletion (see 20260903_fix_account_delete_cascade.sql).
create table public.meta_ads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  plan_id uuid references public.campaign_plans(id) on delete set null,
  ad_index integer,                               -- the creative in that plan's draft it came from
  meta_ad_id text not null unique,
  meta_adset_id text,
  meta_creative_id text,
  name text,                                      -- the name the owner sees in Ads Manager
  source text not null check (source in ('plan_launch', 'chat_add')),
  strategy jsonb,                                 -- what the ad was betting, fixed at launch (adStrategyStamp)
  launched_at timestamptz not null default now()
);
comment on table public.meta_ads is
  'One row per Meta ad Blot made. Facts Blot creates only (ids, placement, launch time, strategy); content lives on the creative, live status on Meta.';
create index meta_ads_campaign on public.meta_ads (user_id, campaign_id, launched_at desc);
create index meta_ads_plan on public.meta_ads (plan_id, ad_index);
alter table public.meta_ads enable row level security;
create policy "Users can view own meta ads" on public.meta_ads
  for select using (auth.uid() = user_id);
create policy "Users can add own meta ads" on public.meta_ads
  for insert with check (auth.uid() = user_id);
