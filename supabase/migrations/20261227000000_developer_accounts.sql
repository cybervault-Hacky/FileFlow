-- Developer account entitlement override.
--
-- Exactly one trusted account (meetspace16@gmail.com, matched
-- case-insensitively) receives the special `developer` identity tier:
-- all implemented Free/Pro/Team capabilities, unlimited credits, and
-- the developer avatar collection. This is an entitlement OVERRIDE
-- resolved server-side — it creates NO payment, subscription, referral
-- or usage records, and it does not bypass RLS, ownership checks, or
-- private chat/file-sharing authorization.
--
-- Security model:
--   * `developer_accounts` is service-role only: RLS enabled, zero
--     policies, and all grants revoked from PUBLIC/anon/authenticated.
--     Ordinary users cannot read or write it through the API.
--   * The only writer is the SECURITY DEFINER trigger below, which keys
--     off auth.users.email (verified by Supabase Auth) — never off
--     client-submitted data, profile fields, or request bodies.
--   * Users cannot assign themselves Developer status via the frontend,
--     any API route, profile edits, or direct table manipulation.
--
-- Reversible: drop trigger ff_sync_developer_account on auth.users,
-- drop function ff_sync_developer_account(), drop table
-- developer_accounts. To revoke one account: delete its row (the
-- trigger re-syncs on email change; a manual delete lasts until the
-- next auth.users email update, after which the trigger re-adds it —
-- change the email constant in the function to revoke permanently).

create table if not exists public.developer_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique check (email = lower(email)),
  created_at timestamptz not null default now()
);

alter table public.developer_accounts enable row level security;

revoke all on table public.developer_accounts from public, anon, authenticated;
grant select, insert, update, delete on table public.developer_accounts to service_role;

create or replace function public.ff_sync_developer_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.developer_accounts where user_id = old.id;
    return old;
  end if;
  if lower(coalesce(new.email, '')) = 'meetspace16@gmail.com' then
    insert into public.developer_accounts (user_id, email)
    values (new.id, lower(new.email))
    on conflict (user_id) do update set email = excluded.email;
  else
    delete from public.developer_accounts where user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists ff_sync_developer_account on auth.users;
create trigger ff_sync_developer_account
  after insert or update of email or delete on auth.users
  for each row execute function public.ff_sync_developer_account();

revoke all on function public.ff_sync_developer_account() from public, anon, authenticated;

-- Backfill: attach the role if the account already exists.
insert into public.developer_accounts (user_id, email)
select id, lower(email) from auth.users
where lower(email) = 'meetspace16@gmail.com'
on conflict (user_id) do nothing;
