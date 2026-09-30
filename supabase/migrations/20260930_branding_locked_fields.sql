-- Brand kit locks: fields a website re-import must leave alone.
-- Shape: { "fields": ["business_description", ...], "value_props": ["exact item text", ...] }
alter table public.branding add column if not exists locked_fields jsonb not null default '{}'::jsonb;
