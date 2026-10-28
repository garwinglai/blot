-- Let an agent be stopped for "never launched".
--
-- armWaitingAgents stops an agent whose pushed campaign sat on Meta for 14 days without going
-- live, and stamps it 'never_launched'. The CHECK list never had that value, so the update was
-- refused, the agent stayed waiting, and every sweep tick emailed the owner again (3 a morning).

alter table public.campaign_schedules
  drop constraint if exists campaign_schedules_paused_reason_check;

alter table public.campaign_schedules
  add constraint campaign_schedules_paused_reason_check check (paused_reason in (
    'campaign_not_live', 'trial_ended', 'out_of_credits', 'meta_disconnected', 'never_launched'
  ));
