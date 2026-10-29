-- Every ad's content as its own row, and which content each live Meta ad showed when.
--
-- ad_creatives replaces the `creatives` ARRAY on creative_cohort_drafts. That array held
-- every ad of a plan in one value, so changing one ad meant reading all of them, changing
-- one, and writing all of them back; two edits that overlapped could silently undo each
-- other. One row per ad lets each save touch only its own ad. creative_cohort_drafts keeps
-- the build session (locked_state); its `creatives` column is dropped in a later migration
-- once nothing reads it.
--
-- A row is one VERSION of an ad. Before launch a version is edited in place (it never ran).
-- Once it ran, a change is a NEW row that replaces it (replaces_creative_id) and the old
-- one is marked superseded, so the record of what ran is never rewritten. Changes made in
-- Ads Manager are captured the same way (origin 'ads_manager'). `body` is the ad exactly
-- as the code uses it today (copy, angle, picture, cards, button); only the keys we look
-- things up by are columns.
--
-- meta_ad_versions says which version each Meta ad showed from when, and who changed it.
-- Meta reports results by day, so this is what lets results be split before and after an
-- edit instead of crediting the new words with the old words' spend.
--
-- Every foreign key cascades or nulls itself: a NO ACTION key would abort account
-- deletion (see 20260903_fix_account_delete_cascade.sql).
create table public.ad_creatives (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid references public.campaign_plans(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete cascade,  -- set when there is no plan (an ad added to an imported campaign)
  ad_index integer not null,                                            -- the ad's slot: in its plan, else in its campaign
  body jsonb not null,
  origin text not null default 'blot' check (origin in ('blot', 'ads_manager')),
  replaces_creative_id uuid references public.ad_creatives(id) on delete set null,
  superseded_at timestamptz,                                            -- set when a newer version replaced it
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (plan_id is not null or campaign_id is not null)
);
comment on table public.ad_creatives is
  'One row per version of an ad''s content. Edited in place until it runs; after that a change is a new row that replaces it. body = the ad as the code uses it.';
-- One current version per slot.
create unique index ad_creatives_current_plan_slot
  on public.ad_creatives (plan_id, ad_index) where superseded_at is null and plan_id is not null;
create unique index ad_creatives_current_campaign_slot
  on public.ad_creatives (campaign_id, ad_index) where superseded_at is null and plan_id is null;
create index ad_creatives_user on public.ad_creatives (user_id, plan_id);
create or replace function public._touch_ad_creatives_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql set search_path = public;
create trigger ad_creatives_touch_updated
before update on public.ad_creatives
for each row execute function public._touch_ad_creatives_updated_at();
alter table public.ad_creatives enable row level security;
create policy "Users can view own ad creatives" on public.ad_creatives
  for select using (auth.uid() = user_id);
create policy "Users can add own ad creatives" on public.ad_creatives
  for insert with check (auth.uid() = user_id);
create policy "Users can change own ad creatives" on public.ad_creatives
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can remove own ad creatives" on public.ad_creatives
  for delete using (auth.uid() = user_id);

create table public.meta_ad_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  meta_ad_id text not null references public.meta_ads(meta_ad_id) on delete cascade,
  creative_id uuid references public.ad_creatives(id) on delete set null,
  meta_creative_id text,                                                -- Meta's id for that content; a new one means it changed
  meta_media_key text,                                                  -- Meta's image hash (or video id) it showed; a new one means the picture changed
  shown_from timestamptz not null,
  changed_by text not null check (changed_by in ('blot', 'ads_manager')),
  unique (meta_ad_id, shown_from)
);
comment on table public.meta_ad_versions is
  'Which content each Meta ad showed from when, and who changed it. Splits results before and after an edit.';
create index meta_ad_versions_ad on public.meta_ad_versions (meta_ad_id, shown_from desc);
alter table public.meta_ad_versions enable row level security;
create policy "Users can view own meta ad versions" on public.meta_ad_versions
  for select using (auth.uid() = user_id);
create policy "Users can add own meta ad versions" on public.meta_ad_versions
  for insert with check (auth.uid() = user_id);
