-- What Blot knows about a business: a pool of short facts, each with where it came from.
--
-- The brand kit keeps the rules every ad obeys (name, logo, colors, font, words to avoid).
-- This holds what is TRUE about the business, which the ad step builds ideas from:
--   how_it_works    what it is, how it works, what the buyer gets
--   customer_words  a customer's own words, verbatim: a review, a testimonial, a question
--   brand_words     the business's own line, verbatim, showing how it talks
--   proof           something it can back up: a number, a rating, a guarantee, a credential
--   alternative     what the buyer would use instead, and how this differs
--   detail          any other concrete fact
--
-- removed_at is a tombstone: a fact the owner deleted is not re-added by the next scrape.
--
-- Paste into Supabase Studio → SQL Editor and run once. Safe to re-run.

create table if not exists public.business_facts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  business_id      uuid not null references public.business_profiles(id) on delete cascade,
  product_id       uuid references public.products(id) on delete cascade,
  kind             text not null check (kind in ('how_it_works', 'customer_words', 'brand_words', 'proof', 'alternative', 'detail')),
  text             text not null,
  source           text not null check (source in ('site', 'owner', 'old_brand_kit', 'ad_library', 'results')),
  source_url       text,
  edited_by_owner  boolean not null default false,
  removed_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists idx_business_facts_business on public.business_facts(business_id) where removed_at is null;
create unique index if not exists uq_business_facts_text on public.business_facts(business_id, kind, md5(text));

alter table public.business_facts enable row level security;

drop policy if exists "business_facts_select_own" on public.business_facts;
create policy "business_facts_select_own" on public.business_facts for select using (auth.uid() = user_id);
drop policy if exists "business_facts_insert_own" on public.business_facts;
create policy "business_facts_insert_own" on public.business_facts for insert with check (auth.uid() = user_id);
drop policy if exists "business_facts_update_own" on public.business_facts;
create policy "business_facts_update_own" on public.business_facts for update using (auth.uid() = user_id);
drop policy if exists "business_facts_delete_own" on public.business_facts;
create policy "business_facts_delete_own" on public.business_facts for delete using (auth.uid() = user_id);

create or replace function public._touch_business_facts_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists business_facts_touch_updated on public.business_facts;
create trigger business_facts_touch_updated before update on public.business_facts
for each row execute function public._touch_business_facts_updated_at();

-- Where the deep read of the site stands, so the brand kit can say it is still reading.
--   reading | ready | failed ; null means it never ran (an account from before this table).
alter table public.business_profiles add column if not exists facts_status text
  check (facts_status is null or facts_status in ('reading', 'ready', 'failed'));
alter table public.business_profiles add column if not exists facts_read_at timestamptz;

-- Carry every existing brand kit's knowledge over, so nothing an owner or a scrape wrote is lost.
-- The old columns stay as they are.
insert into public.business_facts (user_id, business_id, kind, text, source)
select bp.user_id, bp.id, 'detail', trim(case jsonb_typeof(v) when 'string' then v #>> '{}' else v ->> 'text' end), 'old_brand_kit'
from public.branding b
join public.business_profiles bp on bp.id = b.business_id
cross join lateral jsonb_array_elements(case when jsonb_typeof(b.value_props) = 'array' then b.value_props else '[]'::jsonb end) v
where trim(coalesce(case jsonb_typeof(v) when 'string' then v #>> '{}' else v ->> 'text' end, '')) <> ''
on conflict do nothing;

insert into public.business_facts (user_id, business_id, kind, text, source)
select bp.user_id, bp.id, 'brand_words', trim(line), 'old_brand_kit'
from public.branding b
join public.business_profiles bp on bp.id = b.business_id
cross join lateral unnest(coalesce(b.brand_voice_examples, '{}')) line
where trim(line) <> ''
on conflict do nothing;

insert into public.business_facts (user_id, business_id, kind, text, source)
select bp.user_id, bp.id, 'detail', trim(b.positioning_notes), 'old_brand_kit'
from public.branding b
join public.business_profiles bp on bp.id = b.business_id
where trim(coalesce(b.positioning_notes, '')) <> ''
on conflict do nothing;
