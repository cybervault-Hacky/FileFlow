-- =====================================================================
-- FileFlow Professional Upgrade — Part 5
--
-- 1. Smart Onboarding Checklist:
--    - Creates user_onboarding_preferences table for persisting dismissal,
--      celebration state, and exploration tracking.
--    - Strictly isolated to authenticated user with RLS.
-- =====================================================================

create table if not exists public.user_onboarding_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  is_dismissed boolean not null default false,
  celebration_shown boolean not null default false,
  explored_tools boolean not null default false,
  explored_community boolean not null default false,
  version text not null default 'v1',
  updated_at timestamptz not null default now()
);

create index if not exists user_onboarding_preferences_user_idx
  on public.user_onboarding_preferences (user_id);

alter table public.user_onboarding_preferences enable row level security;

drop policy if exists "user onboarding preferences own select" on public.user_onboarding_preferences;
create policy "user onboarding preferences own select"
  on public.user_onboarding_preferences for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user onboarding preferences own insert" on public.user_onboarding_preferences;
create policy "user onboarding preferences own insert"
  on public.user_onboarding_preferences for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "user onboarding preferences own update" on public.user_onboarding_preferences;
create policy "user onboarding preferences own update"
  on public.user_onboarding_preferences for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user onboarding preferences own delete" on public.user_onboarding_preferences;
create policy "user onboarding preferences own delete"
  on public.user_onboarding_preferences for delete to authenticated
  using (user_id = auth.uid());
