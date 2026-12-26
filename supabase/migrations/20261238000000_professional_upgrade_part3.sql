-- =====================================================================
-- FileFlow Professional Upgrade — Part 3
--
-- 1. Advanced Collections:
--    - Adds cover_preset, cover_url, and sort_order to community_collections
--    - Adds position to community_collection_items
-- 2. Share Analytics:
--    - Creates share_analytics_events table for tracking views, downloads,
--      expired attempts, and download-limit reached events.
--    - Enables RLS with sender-only read policy.
-- =====================================================================

-- 1. Collections Enhancements
alter table if exists public.community_collections
  add column if not exists cover_preset text default 'midnight',
  add column if not exists cover_url text,
  add column if not exists sort_order text default 'recent';

alter table if exists public.community_collection_items
  add column if not exists position integer default 0;

create index if not exists community_collection_items_pos_idx
  on public.community_collection_items (collection_id, position, created_at desc);

-- 2. Share Analytics Events Table
create table if not exists public.share_analytics_events (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.file_shares (id) on delete cascade,
  event_type text not null check (event_type in ('view', 'download', 'expired_attempt', 'limit_reached')),
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists share_analytics_share_created_idx
  on public.share_analytics_events (share_id, created_at desc);

create index if not exists share_analytics_events_actor_idx
  on public.share_analytics_events (share_id, actor_id, event_type, created_at desc);

create index if not exists share_analytics_event_type_idx
  on public.share_analytics_events (event_type, created_at desc);

alter table public.share_analytics_events enable row level security;

-- Only the sender/owner of the share can view its analytics
drop policy if exists "share analytics sender select" on public.share_analytics_events;
create policy "share analytics sender select"
  on public.share_analytics_events for select to authenticated
  using (
    exists (
      select 1 from public.file_shares
      where public.file_shares.id = public.share_analytics_events.share_id
        and public.file_shares.sender_id = auth.uid()
    )
  );
