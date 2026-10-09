-- One row per daily morning check (quiet or escalated). Written by the scheduler with the
-- service role (recordMorningCheck.js); the Report tab shows the quiet notes since the latest
-- full read (campaign_health_scores.computed_at). The bell note is a delivery and is skipped
-- when in-app notes are off, so it could not be the record. Applied by hand 2026-10-09.
create table public.campaign_morning_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  campaign_id text not null,                      -- Meta campaign id, same key as campaign_health_scores
  checked_at timestamptz not null default now(),
  note text not null,                             -- what the check told the owner
  asked_for_full_read boolean not null default false,
  reason text,                                    -- what it said would differ, when it asked
  verdict text                                    -- the grade it carried forward
);
comment on table public.campaign_morning_checks is
  'One row per daily morning check (quiet or escalated). Written by the scheduler with the service role; the Report tab shows the notes since the latest full read (campaign_health_scores.computed_at).';
create index campaign_morning_checks_lookup
  on public.campaign_morning_checks (user_id, campaign_id, checked_at desc);
alter table public.campaign_morning_checks enable row level security;
create policy "Users can view own morning checks" on public.campaign_morning_checks
  for select using (auth.uid() = user_id);
