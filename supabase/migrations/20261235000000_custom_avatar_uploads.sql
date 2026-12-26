-- -----------------------------------------------------------------------------
-- Custom Avatar Uploads for Pro, Team, and Developer Accounts
-- Adds avatar_url to profiles and sets up the public avatars storage bucket
-- with strict ownership-based RLS policies.
-- -----------------------------------------------------------------------------

-- 1. Add avatar_url column to profiles
alter table public.profiles
  add column if not exists avatar_url text;

-- 2. Ensure public avatars bucket exists
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

-- 3. Storage RLS policies for the avatars bucket
-- Anyone can read avatars publicly (profile pictures on community, posts, etc.)
drop policy if exists "avatars public read" on storage.objects;
create policy "avatars public read"
  on storage.objects for select
  using (bucket_id = 'avatars');

-- Authenticated users can insert only into their own folder: user_id/*
drop policy if exists "avatars owner upload" on storage.objects;
create policy "avatars owner upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Authenticated users can update only their own files
drop policy if exists "avatars owner update" on storage.objects;
create policy "avatars owner update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Authenticated users can delete only their own files
drop policy if exists "avatars owner delete" on storage.objects;
create policy "avatars owner delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
