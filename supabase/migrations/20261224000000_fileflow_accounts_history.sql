-- FileFlow — accounts & processing history (Phase 4)
-- Apply with either:
--   * Supabase Dashboard -> SQL Editor -> paste this whole file -> Run, or
--   * Supabase CLI: supabase db push (after `supabase link`)
--
-- Privacy model: this database stores METADATA ONLY (filenames, formats,
-- sizes, tool, timestamps). File contents are never uploaded or stored.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------ file_history
create table if not exists public.file_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  output_filename text check (output_filename is null or char_length(output_filename) <= 255),
  tool_type text not null check (
    tool_type in ('image-converter', 'image-compressor', 'image-resizer', 'pdf-merger', 'pdf-splitter')
  ),
  input_format text,
  output_format text,
  file_size_before bigint not null check (file_size_before >= 0),
  file_size_after bigint check (file_size_after is null or file_size_after >= 0),
  status text not null default 'completed' check (status in ('completed', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists file_history_user_created_idx
  on public.file_history (user_id, created_at desc);

-- ------------------------------------------------------- updated_at upkeep
create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_profiles_updated_at();

-- ------------------------------------------- auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- --------------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.file_history enable row level security;

-- profiles: each user can read/insert/update ONLY their own row.
drop policy if exists "Profiles are viewable by their owner" on public.profiles;
create policy "Profiles are viewable by their owner"
  on public.profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- file_history: each user can insert/read/delete ONLY their own rows.
-- Deliberately NO update policy: history rows are immutable.
drop policy if exists "Users can view their own history" on public.file_history;
create policy "Users can view their own history"
  on public.file_history for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can add their own history" on public.file_history;
create policy "Users can add their own history"
  on public.file_history for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own history" on public.file_history;
create policy "Users can delete their own history"
  on public.file_history for delete to authenticated
  using (auth.uid() = user_id);

-- ------------------------------------------------------------- privileges
revoke all on public.profiles from anon;
revoke all on public.file_history from anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, delete on public.file_history to authenticated;
