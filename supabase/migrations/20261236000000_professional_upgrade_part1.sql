-- -----------------------------------------------------------------------------
-- FileFlow Professional Upgrade — Part 1
-- 1. Profile extensions: social links, bio, cover photo/preset, avatar frame
-- 2. User presence extensions: status (online/away/busy/dnd/invisible), custom status
-- 3. Storage bucket for profile covers with strict ownership RLS policies
-- -----------------------------------------------------------------------------

-- 1. Extend profiles with professional profile attributes
alter table public.profiles
  add column if not exists github_url text,
  add column if not exists portfolio_url text,
  add column if not exists twitter_url text,
  add column if not exists linkedin_url text,
  add column if not exists cover_url text,
  add column if not exists cover_preset text default 'midnight',
  add column if not exists frame_id text default 'frame-none';

-- 2. Extend user_presence with status and custom status text
alter table public.user_presence
  add column if not exists status text not null default 'online',
  add column if not exists custom_status text,
  add column if not exists updated_at timestamptz not null default now();

-- Ensure status has valid allowed values
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'user_presence_status_check'
  ) then
    alter table public.user_presence
      add constraint user_presence_status_check
      check (status in ('online', 'away', 'busy', 'dnd', 'invisible'));
  end if;
end $$;

-- 3. Storage bucket for profile covers
insert into storage.buckets (id, name, public)
values ('profile-covers', 'profile-covers', true)
on conflict (id) do update set public = true;

-- Storage RLS policies for profile-covers bucket
drop policy if exists "profile-covers public read" on storage.objects;
create policy "profile-covers public read"
  on storage.objects for select
  using (bucket_id = 'profile-covers');

drop policy if exists "profile-covers owner upload" on storage.objects;
create policy "profile-covers owner upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "profile-covers owner update" on storage.objects;
create policy "profile-covers owner update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "profile-covers owner delete" on storage.objects;
create policy "profile-covers owner delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
