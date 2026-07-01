-- Create a private "videos" bucket for user-uploaded video assets.
-- Mirrors the "assets" bucket: private, per-user folders ({user_id}/...),
-- 100MB ceiling, common ad-video mime types only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'videos',
  'videos',
  false,
  104857600, -- 100MB
  array['video/mp4', 'video/quicktime', 'video/webm']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- RLS: users may only touch files inside their own {user_id}/ folder.
create policy "Users can upload their own videos"
  on storage.objects for insert
  with check (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

create policy "Users can read their own videos"
  on storage.objects for select
  using (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );

create policy "Users can delete their own videos"
  on storage.objects for delete
  using (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = (auth.uid())::text
  );
