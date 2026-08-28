-- ============================================================
-- page-shots — the pictures a landing-page audit was written from.
--
-- ⚠️ THE CAPTURE HOST EXPIRES ITS URLS, SO A STORED AUDIT LOSES ITS EVIDENCE.
-- Firecrawl's screenshot links go dead within days. Until now the page viewer
-- re-fetched one on every open, which meant a report older than the link showed
-- its findings with nothing to point at — and a finding that says "the price is
-- below the fold" is a claim the owner cannot check. The analysis is kept for 30
-- days; the evidence has to last as long as the analysis.
--
-- Mirrors the "videos" and "assets" buckets: private, per-user {user_id}/
-- folders, RLS on the first path segment.
--
-- ⚠️ WHAT IS STORED IS THE NORMALIZED RENDER, NOT THE RAW CAPTURE. renderFullPage
-- resizes to exactly VIEWPORTS[v].width before writing, which is what makes
-- "section N starts at (N-1) * sectionHeight" exact rather than approximate.
-- Storing the raw capture would leave every crop and every scroll-to-finding a
-- few pixels out, drifting further down the page.
--
-- SIZE: a rendered page is roughly 400KB-1MB per viewport, so ~1.5MB per audit,
-- bounded by the 30-day prune on landing_page_audits. Both delete paths remove
-- the blobs — see services/analysis/onDemand/pageShots.js.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'page-shots',
  'page-shots',
  false,
  20971520, -- 20MB. A very long page at 640px wide lands well under this.
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- RLS: users may only touch files inside their own {user_id}/ folder.
--
-- Dropped first so this file can be re-run. A migration that dies halfway leaves a bucket with
-- some of its policies and no way to finish without hand-editing the file, which is how a bucket
-- ends up live and readable by the wrong person.
drop policy if exists "Users can upload their own page shots" on storage.objects;
create policy "Users can upload their own page shots"
  on storage.objects for insert
  with check (
    bucket_id = 'page-shots'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

drop policy if exists "Users can read their own page shots" on storage.objects;
create policy "Users can read their own page shots"
  on storage.objects for select
  using (
    bucket_id = 'page-shots'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

drop policy if exists "Users can delete their own page shots" on storage.objects;
create policy "Users can delete their own page shots"
  on storage.objects for delete
  using (
    bucket_id = 'page-shots'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

-- No UPDATE policy: a shot is what the page looked like at one moment, the same
-- reason landing_page_audits has no UPDATE policy. Overwriting one would make the
-- picture disagree with the findings written from it.

-- Down (manual):
--   delete from storage.objects where bucket_id = 'page-shots';
--   delete from storage.buckets where id = 'page-shots';
