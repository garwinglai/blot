-- ════════════════════════════════════════════════════════════════════════════
-- Typed offers, so ABSENCE becomes a countable fact.
--
-- ⚠️ THE POINT IS THE EMPTY ROW. `offer` is free text in the advertiser's own
-- words, which is right for display and useless for counting: "Save Up To 70%"
-- and "30% off" are the same KIND of offer and no query can tell. The finding an
-- owner acts on is not what one rival wrote, it is that nobody in the category
-- states a guarantee — and a null text column cannot distinguish "no discount"
-- from "no discount, no price, no guarantee, no deadline".
--
-- Measured on a live three-rival set: 21 live ads, ZERO stating any deal, while
-- all three claimed licensed and insured and one led with a Google rating. The
-- old shape rendered that as an empty section. It is the strongest strategic
-- finding in the run.
--
-- Additive and re-runnable. Nothing is dropped; `offer` keeps its verbatim text.
-- ════════════════════════════════════════════════════════════════════════════

alter table competitor_research_ads
  add column if not exists offer_kinds text[] not null default '{}';

-- ⚠️ VALIDATED AS A SET, NOT AS AN ENUM COLUMN, because an ad can make more than
-- one offer at once — "5.0 rated, fully licensed and insured, book by Friday" is
-- three. A check over the array keeps the vocabulary closed without forcing one
-- kind per ad.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'research_ad_offer_kinds_known'
  ) then
    alter table competitor_research_ads
      add constraint research_ad_offer_kinds_known check (
        offer_kinds <@ array[
          'discount',       -- a percentage or amount off, a sale, buy-one-get-one
          'price',          -- an actual price appears in the copy
          'guarantee',      -- money back, warranty, satisfaction promise
          'deadline',       -- book by, ends soon, spots filling, limited run
          'free_shipping',
          'credential',     -- licensed, insured, certified, veteran owned
          'proof',          -- a rating, a review count, "#1", customers served
          'bundle'          -- package, kit, more for the same money
        ]::text[]
      );
  end if;
end $$;

-- Every kind an owner might want to filter or group by, across their whole
-- history. GIN is the index type for array containment.
create index if not exists idx_research_ads_offer_kinds
  on competitor_research_ads using gin (offer_kinds);

-- ── Verification ────────────────────────────────────────────────────────────
-- Expect the column present, the constraint present, and every existing row at
-- '{}' (nothing has been tagged yet — old runs simply have no typed offers).
select
  (select count(*) from information_schema.columns
     where table_name = 'competitor_research_ads' and column_name = 'offer_kinds') as column_added,
  (select count(*) from pg_constraint
     where conname = 'research_ad_offer_kinds_known') as constraint_added,
  (select count(*) from competitor_research_ads where offer_kinds = '{}') as rows_untagged,
  (select count(*) from competitor_research_ads) as rows_total;
