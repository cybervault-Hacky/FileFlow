-- =====================================================================
-- FileFlow Professional Upgrade — Part 2
--
-- 1. Notification Center 2.0:
--    - Adds category and is_dismissed to notifications table
--    - Creates notification_preferences table with RLS
-- 2. Universal Bookmarks & Favorites:
--    - Creates user_bookmarks table for tools, posts, workflows, resources
--    - RLS ownership enforcement and indexes
-- =====================================================================

-- 1. Notifications table updates
alter table if exists public.notifications
  add column if not exists category text default 'community',
  add column if not exists is_dismissed boolean not null default false;

create index if not exists notifications_user_category_idx
  on public.notifications (user_id, category, created_at desc)
  where is_dismissed = false;

create index if not exists notifications_user_dismissed_idx
  on public.notifications (user_id, is_dismissed, is_read);

-- Backfill notification categories based on existing types
update public.notifications
set category = case
  when type in ('friend_request', 'friend_accepted', 'friend_removed') then 'friends'
  when type in ('message') then 'chat'
  when type in ('file_shared', 'share_revoked', 'share_downloaded') then 'sharing'
  when type in ('membership_upgraded', 'membership_cancelled', 'membership_expired', 'payment_received', 'qr_payment_verified') then 'membership'
  when type in ('referral_completed', 'profile_updated', 'avatar_updated') then 'account'
  when type in ('password_changed', 'login_new_device', 'security_alert') then 'security'
  else 'community'
end
where category is null or category = 'community';

-- 2. Notification preferences table
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  community boolean not null default true,
  friends boolean not null default true,
  chat boolean not null default true,
  sharing boolean not null default true,
  membership boolean not null default true,
  account boolean not null default true,
  security boolean not null default true check (security = true),
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

drop policy if exists "notification preferences own select" on public.notification_preferences;
create policy "notification preferences own select"
  on public.notification_preferences for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "notification preferences own insert" on public.notification_preferences;
create policy "notification preferences own insert"
  on public.notification_preferences for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "notification preferences own update" on public.notification_preferences;
create policy "notification preferences own update"
  on public.notification_preferences for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 3. Universal Bookmarks table
create table if not exists public.user_bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_type text not null check (item_type in ('tool', 'post', 'workflow', 'resource', 'other')),
  item_id text not null,
  title text not null,
  description text,
  category text,
  url text not null,
  metadata jsonb not null default '{}'::jsonb,
  collection_id uuid references public.community_collections (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint user_bookmarks_unique_item unique (user_id, item_type, item_id)
);

create index if not exists user_bookmarks_user_created_idx
  on public.user_bookmarks (user_id, created_at desc);

create index if not exists user_bookmarks_user_type_idx
  on public.user_bookmarks (user_id, item_type, created_at desc);

create index if not exists user_bookmarks_collection_idx
  on public.user_bookmarks (collection_id)
  where collection_id is not null;

alter table public.user_bookmarks enable row level security;

drop policy if exists "user bookmarks own select" on public.user_bookmarks;
create policy "user bookmarks own select"
  on public.user_bookmarks for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user bookmarks own insert" on public.user_bookmarks;
create policy "user bookmarks own insert"
  on public.user_bookmarks for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "user bookmarks own update" on public.user_bookmarks;
create policy "user bookmarks own update"
  on public.user_bookmarks for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user bookmarks own delete" on public.user_bookmarks;
create policy "user bookmarks own delete"
  on public.user_bookmarks for delete to authenticated
  using (user_id = auth.uid());
