-- =====================================================================
-- FileFlow Professional Upgrade — Part 4
--
-- 1. Customizable Dashboard:
--    - Creates user_dashboard_layouts table for storing per-user widget ordering,
--      visibility, and size configuration.
-- 2. Personal Workspace:
--    - Creates user_pinned_tools table for quick tool access and reordering.
--    - Creates user_workspace_sections table for organizing custom workflows and saved items.
-- 3. Keyboard Shortcuts 2.0:
--    - Creates user_shortcut_preferences table for custom keybinding overrides.
-- =====================================================================

-- 1. User Dashboard Layouts Table
create table if not exists public.user_dashboard_layouts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  widgets jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists user_dashboard_layouts_user_idx
  on public.user_dashboard_layouts (user_id);

alter table public.user_dashboard_layouts enable row level security;

drop policy if exists "user dashboard layout own select" on public.user_dashboard_layouts;
create policy "user dashboard layout own select"
  on public.user_dashboard_layouts for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user dashboard layout own insert" on public.user_dashboard_layouts;
create policy "user dashboard layout own insert"
  on public.user_dashboard_layouts for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "user dashboard layout own update" on public.user_dashboard_layouts;
create policy "user dashboard layout own update"
  on public.user_dashboard_layouts for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user dashboard layout own delete" on public.user_dashboard_layouts;
create policy "user dashboard layout own delete"
  on public.user_dashboard_layouts for delete to authenticated
  using (user_id = auth.uid());

-- 2. User Pinned Tools Table
create table if not exists public.user_pinned_tools (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tool_slug text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint user_pinned_tools_unique unique (user_id, tool_slug)
);

create index if not exists user_pinned_tools_user_pos_idx
  on public.user_pinned_tools (user_id, position asc, created_at desc);

alter table public.user_pinned_tools enable row level security;

drop policy if exists "user pinned tools own select" on public.user_pinned_tools;
create policy "user pinned tools own select"
  on public.user_pinned_tools for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user pinned tools own insert" on public.user_pinned_tools;
create policy "user pinned tools own insert"
  on public.user_pinned_tools for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "user pinned tools own update" on public.user_pinned_tools;
create policy "user pinned tools own update"
  on public.user_pinned_tools for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user pinned tools own delete" on public.user_pinned_tools;
create policy "user pinned tools own delete"
  on public.user_pinned_tools for delete to authenticated
  using (user_id = auth.uid());

-- 3. User Workspace Sections Table
create table if not exists public.user_workspace_sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  icon text not null default 'folder',
  position integer not null default 0,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_workspace_sections_user_pos_idx
  on public.user_workspace_sections (user_id, position asc, created_at desc);

alter table public.user_workspace_sections enable row level security;

drop policy if exists "user workspace sections own select" on public.user_workspace_sections;
create policy "user workspace sections own select"
  on public.user_workspace_sections for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user workspace sections own insert" on public.user_workspace_sections;
create policy "user workspace sections own insert"
  on public.user_workspace_sections for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "user workspace sections own update" on public.user_workspace_sections;
create policy "user workspace sections own update"
  on public.user_workspace_sections for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user workspace sections own delete" on public.user_workspace_sections;
create policy "user workspace sections own delete"
  on public.user_workspace_sections for delete to authenticated
  using (user_id = auth.uid());

-- 4. User Shortcut Preferences Table
create table if not exists public.user_shortcut_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  shortcuts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists user_shortcut_preferences_user_idx
  on public.user_shortcut_preferences (user_id);

alter table public.user_shortcut_preferences enable row level security;

drop policy if exists "user shortcut preferences own select" on public.user_shortcut_preferences;
create policy "user shortcut preferences own select"
  on public.user_shortcut_preferences for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "user shortcut preferences own insert" on public.user_shortcut_preferences;
create policy "user shortcut preferences own insert"
  on public.user_shortcut_preferences for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "user shortcut preferences own update" on public.user_shortcut_preferences;
create policy "user shortcut preferences own update"
  on public.user_shortcut_preferences for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "user shortcut preferences own delete" on public.user_shortcut_preferences;
create policy "user shortcut preferences own delete"
  on public.user_shortcut_preferences for delete to authenticated
  using (user_id = auth.uid());
