-- A ratio Meta reports on a tiny day can exceed the old column limits: 1 impression and
-- 1 click is a 100% CTR, and numeric(6,4) stops at 99.9999. One such row made Postgres
-- reject the WHOLE upsert batch, so the campaign's daily ledger never saved again.
-- Widening only raises the limits; no stored value changes. Applied by hand 2026-10-08.
alter table public.campaign_metrics_daily
  alter column ctr type numeric(9,4),
  alter column roas type numeric(12,4),
  alter column frequency type numeric(8,2);
