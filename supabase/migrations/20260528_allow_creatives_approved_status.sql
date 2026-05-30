-- Align campaign_plans.status with the v5 wizard lifecycle.
--
-- The wizard advances draft -> approved -> creatives_approved -> pushed, and
-- the approve-creatives route + push gate both key on 'creatives_approved'.
-- The old constraint never included it (and still listed 'images_pending' /
-- 'ready' from a retired creative flow), so every approve-creatives write was
-- rejected with campaign_plans_status_check. No code references the legacy
-- values and no rows use them, so this resets the constraint to the real
-- lifecycle.

alter table public.campaign_plans
  drop constraint if exists campaign_plans_status_check;

alter table public.campaign_plans
  add constraint campaign_plans_status_check
  check (status = any (array['draft'::text, 'approved'::text, 'creatives_approved'::text, 'pushed'::text]));
