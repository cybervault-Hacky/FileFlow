-- =====================================================================
-- FileFlow Professional Upgrade — Part 6
--
-- 1. Account Security Center:
--    - Creates account_deletion_requests table for safe, audited, and cancelable
--      account deletion workflows.
--    - Creates security_audit_events table for tracking genuine authentication,
--      session revocation, password update, and privacy events.
--    - Strictly isolated to authenticated user with RLS.
-- =====================================================================

-- 1. Account Deletion Requests Table
create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'cancelled')),
  reason text not null,
  feedback text,
  requested_at timestamptz not null default now(),
  scheduled_purge_at timestamptz not null default (now() + interval '14 days'),
  cancelled_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists account_deletion_requests_user_status_idx
  on public.account_deletion_requests (user_id, status, requested_at desc);

alter table public.account_deletion_requests enable row level security;

drop policy if exists "account deletion requests own select" on public.account_deletion_requests;
create policy "account deletion requests own select"
  on public.account_deletion_requests for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "account deletion requests own insert" on public.account_deletion_requests;
create policy "account deletion requests own insert"
  on public.account_deletion_requests for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "account deletion requests own update" on public.account_deletion_requests;
create policy "account deletion requests own update"
  on public.account_deletion_requests for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 2. Security Audit Events Table
create table if not exists public.security_audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_type text not null,
  description text not null,
  ip_address text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists security_audit_events_user_created_idx
  on public.security_audit_events (user_id, created_at desc);

alter table public.security_audit_events enable row level security;

drop policy if exists "security audit events own select" on public.security_audit_events;
create policy "security audit events own select"
  on public.security_audit_events for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "security audit events own insert" on public.security_audit_events;
create policy "security audit events own insert"
  on public.security_audit_events for insert to authenticated
  with check (user_id = auth.uid());
