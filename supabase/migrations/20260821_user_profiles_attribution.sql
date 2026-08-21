-- Where a signup came from, recorded by us instead of taken on faith.
--
-- A live campaign reported 14 leads while this database held zero new accounts,
-- and establishing which number was lying took a full session. The pixel is Meta
-- marking its own exam; this column is the independent record that makes a
-- disagreement discoverable at all.
--
-- jsonb, not six text columns: the shape is { first: {...}, last: {...} } where
-- each touch holds whichever of fbclid / utm_* / gclid were on the URL. Meta
-- attributes to the LAST click before a conversion, so `last` is what its
-- reporting should agree with, while `first` is what actually introduced the
-- person. Keeping only one would make an honest mismatch look like a bug.
alter table public.user_profiles
  add column if not exists attribution jsonb;

comment on column public.user_profiles.attribution is
  'First and last marketing touch captured at signup: { first: {fbclid, utm_source, ...,  at}, last: {...} }. Written once by /auth/callback for a new account. See src/lib/utils/attribution.js.';

-- Finding the ad-attributed signups is the whole point, so make it cheap.
create index if not exists user_profiles_attribution_gin
  on public.user_profiles using gin (attribution);
