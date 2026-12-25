-- FileFlow — Developer Control Center (platform administration).
--
-- Additive migration: existing auth, profiles, plan_entitlements (paid
-- subscriptions), payments, credits, referrals and social data are
-- preserved untouched. This adds three SERVICE-ROLE-ONLY tables and a
-- set of service-role-only RPCs used exclusively by /api/admin/* after
-- the server has verified the caller is the Developer account
-- (lib/admin/server.ts → isDeveloperUser / developer_accounts).
--
--   * admin_membership_grants — manually granted Pro/Team memberships.
--     A genuine paid subscription ALWAYS wins over a manual grant
--     (ff_admin_resolved_tier), grants are rejected outright while a
--     paid period is active, and no payment/subscription rows are ever
--     fabricated. Revoked/expired grants are kept as history.
--   * account_restrictions — suspend / ban records. Suspension expiry
--     is evaluated at read time (no cron needed). Lifting a restriction
--     stamps lifted_at/by instead of deleting, so history survives.
--     User data and payment history are never deleted by moderation.
--   * admin_audit_logs — append-only record of every privileged action
--     (actor, target, previous state, new state, reason, timestamp),
--     written inside the same transaction as the change it describes.
--
-- Security model:
--   * RLS enabled on all three tables with ZERO client policies and all
--     grants revoked from PUBLIC/anon/authenticated — only the
--     service-role API layer can read or write them.
--   * Every mutation RPC re-verifies inside SQL that the actor is the
--     protected Developer account, that the target is NOT the Developer
--     account (the only authorized admin can never be suspended,
--     banned, demoted or granted over), and that paid subscriptions
--     are never overwritten.
--   * The Developer account itself can never be a moderation or
--     membership target: accidental removal of the only admin is
--     structurally impossible through these functions.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------- manual grants
create table if not exists public.admin_membership_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tier text not null check (tier in ('pro', 'team')),
  status text not null default 'active' check (status in ('active', 'revoked')),
  expires_at timestamptz,
  reason text check (reason is null or char_length(reason) <= 500),
  granted_by uuid not null references auth.users (id) on delete cascade,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  revoke_reason text check (revoke_reason is null or char_length(revoke_reason) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists admin_grants_user_created_idx
  on public.admin_membership_grants (user_id, created_at desc);
-- At most one open (non-revoked) manual grant per user.
create unique index if not exists admin_grants_one_open_idx
  on public.admin_membership_grants (user_id) where revoked_at is null;

-- ------------------------------------------------------------- restrictions
create table if not exists public.account_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('suspended', 'banned')),
  reason text not null check (char_length(reason) between 1 and 500),
  expires_at timestamptz,
  created_by uuid not null references auth.users (id) on delete cascade,
  lifted_at timestamptz,
  lifted_by uuid references auth.users (id) on delete set null,
  lift_reason text check (lift_reason is null or char_length(lift_reason) <= 500),
  created_at timestamptz not null default now(),
  check (kind = 'suspended' or expires_at is null)
);
create index if not exists restrictions_user_created_idx
  on public.account_restrictions (user_id, created_at desc);
create index if not exists restrictions_active_idx
  on public.account_restrictions (created_at desc) where lifted_at is null;
-- At most one open (non-lifted) restriction per user.
create unique index if not exists restrictions_one_open_idx
  on public.account_restrictions (user_id) where lifted_at is null;

-- ---------------------------------------------------------------- audit logs
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users (id) on delete cascade,
  actor_email text not null,
  target_user_id uuid references auth.users (id) on delete set null,
  target_email text,
  action text not null check (action in (
    'membership_grant', 'membership_revoke', 'membership_expire_note',
    'account_suspend', 'account_ban', 'account_unsuspend', 'account_unban'
  )),
  previous_state jsonb not null default '{}'::jsonb,
  new_state jsonb not null default '{}'::jsonb,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists audit_created_idx
  on public.admin_audit_logs (created_at desc);
create index if not exists audit_target_created_idx
  on public.admin_audit_logs (target_user_id, created_at desc);

-- ------------------------------------------------------------- RLS lockdown
alter table public.admin_membership_grants enable row level security;
alter table public.account_restrictions enable row level security;
alter table public.admin_audit_logs enable row level security;

revoke all on public.admin_membership_grants, public.account_restrictions,
  public.admin_audit_logs from public, anon, authenticated;
grant select, insert, update, delete on public.admin_membership_grants,
  public.account_restrictions, public.admin_audit_logs to service_role;

-- ------------------------------------------------------------ internal helpers
create or replace function public.ff_admin_is_developer(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.developer_accounts d where d.user_id = p_user)
      or exists (select 1 from auth.users u
                 where u.id = p_user and lower(coalesce(u.email, '')) = 'meetspace16@gmail.com');
$$;

create or replace function public.ff_admin_paid_tier(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when e.plan in ('pro_monthly', 'pro_yearly', 'pro') then 'pro'
    when e.plan = 'team' then 'team'
    else 'free'
  end
  from public.plan_entitlements e
  where e.user_id = p_user
    and e.status in ('active', 'cancelled')
    and e.current_period_end is not null
    and e.current_period_end > now();
$$;

create or replace function public.ff_admin_manual_tier(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((
    select g.tier from public.admin_membership_grants g
    where g.user_id = p_user and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
    order by g.created_at desc limit 1
  ), 'free');
$$;

-- Resolved tier precedence: Developer > genuine paid > manual grant > Free.
-- A paid subscription can therefore never be overwritten by a manual grant.
create or replace function public.ff_admin_resolved_tier(p_user uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  paid text;
begin
  if public.ff_admin_is_developer(p_user) then return 'developer'; end if;
  paid := public.ff_admin_paid_tier(p_user);
  if paid is not null and paid <> 'free' then return paid; end if;
  return public.ff_admin_manual_tier(p_user);
end;
$$;

create or replace function public.ff_admin_tier_source(p_user uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  paid text;
begin
  if public.ff_admin_is_developer(p_user) then return 'developer'; end if;
  paid := public.ff_admin_paid_tier(p_user);
  if paid is not null and paid <> 'free' then return 'paid'; end if;
  if public.ff_admin_manual_tier(p_user) <> 'free' then return 'manual_grant'; end if;
  return 'free';
end;
$$;

create or replace function public.ff_admin_active_restriction(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when r.id is null then null else jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'reason', r.reason,
    'expires_at', r.expires_at, 'created_at', r.created_at, 'created_by', r.created_by
  ) end
  from public.account_restrictions r
  where r.user_id = p_user and r.lifted_at is null
    and (r.expires_at is null or r.expires_at > now())
  order by r.created_at desc limit 1;
$$;

create or replace function public.ff_admin_actor_email(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select lower(coalesce((select email from auth.users where id = p_user), ''));
$$;

create or replace function public.ff_admin_clean_reason(p_reason text)
returns text language sql immutable as $$
  select nullif(btrim(left(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'), 500)), '');
$$;

-- ------------------------------------------------------------- grant membership
create or replace function public.ff_admin_grant_membership(
  p_actor uuid, p_target uuid, p_tier text, p_expires_at timestamptz, p_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_reason text := public.ff_admin_clean_reason(p_reason);
  v_prev_tier text;
  v_prev_source text;
  v_paid text;
  v_grant_id uuid;
begin
  if not public.ff_admin_is_developer(p_actor) then
    raise exception 'developer_required' using errcode = 'P0001';
  end if;
  if p_tier not in ('pro', 'team') then
    raise exception 'invalid_tier' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users where id = p_target) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if public.ff_admin_is_developer(p_target) then
    raise exception 'protected_developer_account' using errcode = 'P0001';
  end if;
  v_paid := public.ff_admin_paid_tier(p_target);
  if v_paid is not null and v_paid <> 'free' then
    raise exception 'paid_subscription_protected' using errcode = 'P0001';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'invalid_expiry' using errcode = 'P0001';
  end if;

  v_prev_tier := public.ff_admin_resolved_tier(p_target);
  v_prev_source := public.ff_admin_tier_source(p_target);

  -- Supersede any existing open manual grant (kept as revoked history).
  update public.admin_membership_grants
  set status = 'revoked', revoked_at = now(), revoked_by = p_actor,
      revoke_reason = 'Superseded by a new manual grant'
  where user_id = p_target and revoked_at is null;

  begin
    insert into public.admin_membership_grants
      (user_id, tier, expires_at, reason, granted_by)
    values (p_target, p_tier, p_expires_at, v_reason, p_actor)
    returning id into v_grant_id;
  exception when unique_violation then
    raise exception 'grant_conflict' using errcode = 'P0001';
  end;

  insert into public.admin_audit_logs
    (actor_id, actor_email, target_user_id, target_email, action, previous_state, new_state, reason)
  values (
    p_actor, public.ff_admin_actor_email(p_actor),
    p_target, public.ff_admin_actor_email(p_target),
    'membership_grant',
    jsonb_build_object('tier', v_prev_tier, 'source', v_prev_source),
    jsonb_build_object('tier', p_tier, 'source', 'manual_grant', 'grant_id', v_grant_id, 'expires_at', p_expires_at),
    v_reason
  );

  return jsonb_build_object(
    'ok', true, 'grant_id', v_grant_id, 'previous_tier', v_prev_tier,
    'tier', p_tier, 'expires_at', p_expires_at
  );
end;
$$;

-- ------------------------------------------------------------- revoke membership
create or replace function public.ff_admin_revoke_membership(
  p_actor uuid, p_target uuid, p_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_reason text := public.ff_admin_clean_reason(p_reason);
  v_prev_tier text;
  v_prev_source text;
  v_paid text;
  v_grant public.admin_membership_grants%rowtype;
begin
  if not public.ff_admin_is_developer(p_actor) then
    raise exception 'developer_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users where id = p_target) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if public.ff_admin_is_developer(p_target) then
    raise exception 'protected_developer_account' using errcode = 'P0001';
  end if;
  v_paid := public.ff_admin_paid_tier(p_target);
  if v_paid is not null and v_paid <> 'free' then
    raise exception 'paid_subscription_protected' using errcode = 'P0001';
  end if;

  select * into v_grant from public.admin_membership_grants
  where user_id = p_target and revoked_at is null
  order by created_at desc limit 1 for update;
  if not found then
    raise exception 'no_manual_grant' using errcode = 'P0001';
  end if;

  v_prev_tier := public.ff_admin_resolved_tier(p_target);
  v_prev_source := public.ff_admin_tier_source(p_target);

  update public.admin_membership_grants
  set status = 'revoked', revoked_at = now(), revoked_by = p_actor, revoke_reason = v_reason
  where id = v_grant.id;

  insert into public.admin_audit_logs
    (actor_id, actor_email, target_user_id, target_email, action, previous_state, new_state, reason)
  values (
    p_actor, public.ff_admin_actor_email(p_actor),
    p_target, public.ff_admin_actor_email(p_target),
    'membership_revoke',
    jsonb_build_object('tier', v_prev_tier, 'source', v_prev_source, 'grant_id', v_grant.id),
    jsonb_build_object('tier', public.ff_admin_resolved_tier(p_target), 'source', public.ff_admin_tier_source(p_target)),
    v_reason
  );

  return jsonb_build_object(
    'ok', true, 'previous_tier', v_prev_tier, 'grant_id', v_grant.id,
    'tier', public.ff_admin_resolved_tier(p_target)
  );
end;
$$;

-- ------------------------------------------------------------- restrict account
create or replace function public.ff_admin_restrict_account(
  p_actor uuid, p_target uuid, p_kind text, p_expires_at timestamptz, p_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_reason text := public.ff_admin_clean_reason(p_reason);
  v_prev jsonb;
  v_id uuid;
begin
  if not public.ff_admin_is_developer(p_actor) then
    raise exception 'developer_required' using errcode = 'P0001';
  end if;
  if p_kind not in ('suspended', 'banned') then
    raise exception 'invalid_restriction_kind' using errcode = 'P0001';
  end if;
  if v_reason is null then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users where id = p_target) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if public.ff_admin_is_developer(p_target) then
    raise exception 'protected_developer_account' using errcode = 'P0001';
  end if;
  if p_kind = 'banned' and p_expires_at is not null then
    raise exception 'invalid_expiry' using errcode = 'P0001';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'invalid_expiry' using errcode = 'P0001';
  end if;

  v_prev := public.ff_admin_active_restriction(p_target);

  update public.account_restrictions
  set lifted_at = now(), lifted_by = p_actor,
      lift_reason = 'Superseded by a new restriction'
  where user_id = p_target and lifted_at is null;

  begin
    insert into public.account_restrictions
      (user_id, kind, reason, expires_at, created_by)
    values (p_target, p_kind, v_reason, p_expires_at, p_actor)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'restriction_conflict' using errcode = 'P0001';
  end;

  insert into public.admin_audit_logs
    (actor_id, actor_email, target_user_id, target_email, action, previous_state, new_state, reason)
  values (
    p_actor, public.ff_admin_actor_email(p_actor),
    p_target, public.ff_admin_actor_email(p_target),
    case when p_kind = 'banned' then 'account_ban' else 'account_suspend' end,
    jsonb_build_object('restriction', v_prev),
    jsonb_build_object('kind', p_kind, 'restriction_id', v_id, 'expires_at', p_expires_at),
    v_reason
  );

  return jsonb_build_object(
    'ok', true, 'restriction_id', v_id, 'kind', p_kind, 'expires_at', p_expires_at
  );
end;
$$;

-- ------------------------------------------------------------- lift restriction
create or replace function public.ff_admin_lift_restriction(
  p_actor uuid, p_target uuid, p_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_reason text := public.ff_admin_clean_reason(p_reason);
  v_row public.account_restrictions%rowtype;
  v_prev jsonb;
begin
  if not public.ff_admin_is_developer(p_actor) then
    raise exception 'developer_required' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users where id = p_target) then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if public.ff_admin_is_developer(p_target) then
    raise exception 'protected_developer_account' using errcode = 'P0001';
  end if;

  select * into v_row from public.account_restrictions
  where user_id = p_target and lifted_at is null
    and (expires_at is null or expires_at > now())
  order by created_at desc limit 1 for update;
  if not found then
    raise exception 'no_active_restriction' using errcode = 'P0001';
  end if;

  v_prev := jsonb_build_object(
    'kind', v_row.kind, 'reason', v_row.reason, 'expires_at', v_row.expires_at
  );

  update public.account_restrictions
  set lifted_at = now(), lifted_by = p_actor, lift_reason = v_reason
  where id = v_row.id;

  insert into public.admin_audit_logs
    (actor_id, actor_email, target_user_id, target_email, action, previous_state, new_state, reason)
  values (
    p_actor, public.ff_admin_actor_email(p_actor),
    p_target, public.ff_admin_actor_email(p_target),
    case when v_row.kind = 'banned' then 'account_unban' else 'account_unsuspend' end,
    jsonb_build_object('restriction', v_prev),
    jsonb_build_object('restriction', null),
    v_reason
  );

  return jsonb_build_object('ok', true, 'previous_kind', v_row.kind);
end;
$$;

-- ------------------------------------------------------------- platform stats
-- Windows: today = current UTC day; this week = last 7 days;
-- this month / 30d = last 30 days. Active (30d) = presence heartbeat,
-- recorded operation, or file history within 30 days.
create or replace function public.ff_admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'utc')::date;
  out jsonb;
  reg_series jsonb;
  ops_series jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'count', x.c) order by x.d), '[]'::jsonb) into reg_series from (
    select d::date as d, count(u.id)::int as c
    from generate_series(v_today - 29, v_today, interval '1 day') d
    left join auth.users u on (u.created_at at time zone 'utc')::date = d::date
    group by d::date
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'count', x.c) order by x.d), '[]'::jsonb) into ops_series from (
    select d::date as d, count(r.id)::int as c
    from generate_series(v_today - 29, v_today, interval '1 day') d
    left join public.usage_records r
      on (r.recorded_at at time zone 'utc')::date = d::date
    group by d::date
  ) x;

  select jsonb_build_object(
    'generated_at', now(),
    'platform', jsonb_build_object(
      'total_users', (select count(*) from auth.users),
      'verified_users', (select count(*) from auth.users where email_confirmed_at is not null),
      'unverified_users', (select count(*) from auth.users where email_confirmed_at is null),
      'active_users_30d', (
        select count(*) from auth.users u
        where exists (select 1 from public.user_presence p where p.user_id = u.id and p.last_seen_at >= now() - interval '30 days')
           or exists (select 1 from public.usage_records r where r.user_id = u.id and r.recorded_at >= now() - interval '30 days')
           or exists (select 1 from public.file_history h where h.user_id = u.id and h.created_at >= now() - interval '30 days')
      ),
      'new_today', (select count(*) from auth.users where (created_at at time zone 'utc')::date = v_today),
      'new_this_week', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
      'new_this_month', (select count(*) from auth.users where created_at >= now() - interval '30 days')
    ),
    'membership', jsonb_build_object(
      'free', (select count(*) from auth.users u where public.ff_admin_resolved_tier(u.id) = 'free'),
      'pro', (select count(*) from auth.users u where public.ff_admin_resolved_tier(u.id) = 'pro'),
      'team', (select count(*) from auth.users u where public.ff_admin_resolved_tier(u.id) = 'team'),
      'developer', (select count(*) from auth.users u where public.ff_admin_resolved_tier(u.id) = 'developer'),
      'paid_pro', (select count(*) from auth.users u where not public.ff_admin_is_developer(u.id) and public.ff_admin_paid_tier(u.id) = 'pro'),
      'paid_team', (select count(*) from auth.users u where not public.ff_admin_is_developer(u.id) and public.ff_admin_paid_tier(u.id) = 'team'),
      'manual_pro', (select count(*) from auth.users u where public.ff_admin_tier_source(u.id) = 'manual_grant' and public.ff_admin_resolved_tier(u.id) = 'pro'),
      'manual_team', (select count(*) from auth.users u where public.ff_admin_tier_source(u.id) = 'manual_grant' and public.ff_admin_resolved_tier(u.id) = 'team'),
      'suspended', (select count(*) from public.account_restrictions r where r.lifted_at is null and r.kind = 'suspended' and (r.expires_at is null or r.expires_at > now())),
      'banned', (select count(*) from public.account_restrictions r where r.lifted_at is null and r.kind = 'banned' and (r.expires_at is null or r.expires_at > now()))
    ),
    'activity', jsonb_build_object(
      'total_operations', (select count(*) from public.usage_records),
      'operations_today', (select count(*) from public.usage_records where (recorded_at at time zone 'utc')::date = v_today),
      'operations_this_month', (select count(*) from public.usage_records where recorded_at >= now() - interval '30 days'),
      'total_file_history', (select count(*) from public.file_history),
      'credits_consumed', (select coalesce(-sum(delta), 0)::bigint from public.credit_ledger where reason = 'consume' and delta < 0),
      'referral_rewards_distributed', (select coalesce(sum(delta), 0)::bigint from public.credit_ledger where reason = 'referral_reward' and delta > 0),
      'completed_referrals', (select count(*) from public.referrals where status = 'completed')
    ),
    'registrations_30d', reg_series,
    'operations_30d', ops_series,
    'top_tools', coalesce((
      select jsonb_agg(jsonb_build_object('tool_type', t.tool_type, 'count', t.c) order by t.c desc, t.tool_type)
      from (
        select tool_type, count(*)::int as c from public.usage_records group by tool_type order by c desc limit 8
      ) t
    ), '[]'::jsonb)
  ) into out;
  return out;
end;
$$;

-- ------------------------------------------------------------- user listing
create or replace function public.ff_admin_users(
  p_search text, p_tier text, p_verified text, p_restriction text,
  p_sort text, p_page int, p_page_size int
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_total int;
  v_rows jsonb;
  v_term text := case when p_search is null or btrim(p_search) = '' then null else '%' || btrim(p_search) || '%' end;
  v_page int := greatest(1, coalesce(p_page, 1));
  v_size int := least(100, greatest(1, coalesce(p_page_size, 20)));
begin
  with base as (
    select
      u.id,
      u.email,
      u.created_at,
      u.email_confirmed_at,
      u.last_sign_in_at,
      p.username,
      p.display_name,
      e.plan as entitlement_plan,
      e.status as entitlement_status,
      public.ff_admin_resolved_tier(u.id) as tier,
      public.ff_admin_tier_source(u.id) as tier_source,
      public.ff_admin_active_restriction(u.id) as restriction,
      (select max(ts) from (
        select p2.last_seen_at as ts from public.user_presence p2 where p2.user_id = u.id
        union all select r.recorded_at from public.usage_records r where r.user_id = u.id
        union all select h.created_at from public.file_history h where h.user_id = u.id
      ) s) as last_activity_at,
      (select count(*) from public.usage_records r2 where r2.user_id = u.id)::int as operations_count,
      greatest(0, coalesce((select sum(delta) from public.credit_ledger l where l.user_id = u.id and l.bucket = 'bonus'), 0)
        - coalesce((select sum(bonus_hold) from public.processing_reservations pr where pr.user_id = u.id and pr.status = 'reserved'), 0))::int as bonus_balance
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.plan_entitlements e on e.user_id = u.id
  ),
  filtered as (
    select * from base
    where (v_term is null or username ilike v_term or display_name ilike v_term or email ilike v_term)
      and (p_tier is null or p_tier = 'all' or tier = p_tier)
      and (p_verified is null or p_verified = 'all'
           or (p_verified = 'verified' and email_confirmed_at is not null)
           or (p_verified = 'unverified' and email_confirmed_at is null))
      and (p_restriction is null or p_restriction = 'all'
           or (p_restriction = 'active' and restriction is not null)
           or (p_restriction = 'suspended' and restriction->>'kind' = 'suspended')
           or (p_restriction = 'banned' and restriction->>'kind' = 'banned')
           or (p_restriction = 'none' and restriction is null))
  )
  select count(*)::int into v_total from filtered;

  with base as (
    select
      u.id,
      u.email,
      u.created_at,
      u.email_confirmed_at,
      u.last_sign_in_at,
      p.username,
      p.display_name,
      e.plan as entitlement_plan,
      e.status as entitlement_status,
      public.ff_admin_resolved_tier(u.id) as tier,
      public.ff_admin_tier_source(u.id) as tier_source,
      public.ff_admin_active_restriction(u.id) as restriction,
      (select max(ts) from (
        select p2.last_seen_at as ts from public.user_presence p2 where p2.user_id = u.id
        union all select r.recorded_at from public.usage_records r where r.user_id = u.id
        union all select h.created_at from public.file_history h where h.user_id = u.id
      ) s) as last_activity_at,
      (select count(*) from public.usage_records r2 where r2.user_id = u.id)::int as operations_count,
      greatest(0, coalesce((select sum(delta) from public.credit_ledger l where l.user_id = u.id and l.bucket = 'bonus'), 0)
        - coalesce((select sum(bonus_hold) from public.processing_reservations pr where pr.user_id = u.id and pr.status = 'reserved'), 0))::int as bonus_balance
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.plan_entitlements e on e.user_id = u.id
  ),
  filtered as (
    select * from base
    where (v_term is null or username ilike v_term or display_name ilike v_term or email ilike v_term)
      and (p_tier is null or p_tier = 'all' or tier = p_tier)
      and (p_verified is null or p_verified = 'all'
           or (p_verified = 'verified' and email_confirmed_at is not null)
           or (p_verified = 'unverified' and email_confirmed_at is null))
      and (p_restriction is null or p_restriction = 'all'
           or (p_restriction = 'active' and restriction is not null)
           or (p_restriction = 'suspended' and restriction->>'kind' = 'suspended')
           or (p_restriction = 'banned' and restriction->>'kind' = 'banned')
           or (p_restriction = 'none' and restriction is null))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'email', email, 'username', username, 'display_name', display_name,
      'created_at', created_at, 'email_verified', email_confirmed_at is not null,
      'email_confirmed_at', email_confirmed_at, 'last_sign_in_at', last_sign_in_at,
      'tier', tier, 'tier_source', tier_source,
      'entitlement_plan', entitlement_plan, 'entitlement_status', entitlement_status,
      'restriction', restriction, 'last_activity_at', last_activity_at,
      'operations_count', operations_count, 'bonus_balance', bonus_balance
    ) order by created_at desc), '[]'::jsonb)
  into v_rows
  from (
    select * from filtered
    order by case when p_sort = 'oldest' then created_at end asc,
             case when p_sort is null or p_sort <> 'oldest' then created_at end desc
    limit v_size offset (v_page - 1) * v_size
  ) page_rows;

  return jsonb_build_object(
    'rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_size,
    'total_pages', case when v_total = 0 then 0 else ceil(v_total::numeric / v_size)::int end
  );
end;
$$;

-- ------------------------------------------------------------- user detail
create or replace function public.ff_admin_user_detail(p_target uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_out jsonb;
  v_credit jsonb;
begin
  if not exists (select 1 from auth.users where id = p_target) then
    return null;
  end if;

  begin
    v_credit := public.ff_credit_status(p_target);
  exception when others then
    v_credit := null;
  end;

  select jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'username', p.username,
    'display_name', p.display_name,
    'avatar_id', p.avatar_id,
    'referral_code', p.referral_code,
    'created_at', u.created_at,
    'profile_updated_at', p.updated_at,
    'email_verified', u.email_confirmed_at is not null,
    'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at,
    'tier', public.ff_admin_resolved_tier(u.id),
    'tier_source', public.ff_admin_tier_source(u.id),
    'is_developer', public.ff_admin_is_developer(u.id),
    'entitlement', case when e.user_id is null then null else jsonb_build_object(
      'plan', e.plan, 'status', e.status, 'mode', e.mode,
      'current_period_start', e.current_period_start,
      'current_period_end', e.current_period_end,
      'source_payment_id', e.source_payment_id, 'updated_at', e.updated_at
    ) end,
    'manual_grant', case when g.id is null then null else jsonb_build_object(
      'id', g.id, 'tier', g.tier, 'expires_at', g.expires_at, 'reason', g.reason,
      'granted_by', g.granted_by, 'created_at', g.created_at,
      'effective', public.ff_admin_manual_tier(u.id) <> 'free'
    ) end,
    'restriction', public.ff_admin_active_restriction(u.id),
    'credits', case when v_credit is null then null else jsonb_build_object(
      'daily_granted', v_credit->'daily_granted',
      'daily_remaining', v_credit->'daily_remaining',
      'daily_consumed_today', v_credit->'daily_consumed_today',
      'bonus_balance', v_credit->'bonus_balance',
      'next_reset_at', v_credit->'next_reset_at',
      'recent_transactions', v_credit->'recent_transactions'
    ) end,
    'usage', jsonb_build_object(
      'total_operations', (select count(*) from public.usage_records r where r.user_id = u.id),
      'operations_30d', (select count(*) from public.usage_records r where r.user_id = u.id and r.recorded_at >= now() - interval '30 days'),
      'credits_consumed', (select coalesce(-sum(delta), 0)::bigint from public.credit_ledger l where l.user_id = u.id and l.reason = 'consume' and l.delta < 0),
      'last_activity_at', (select max(ts) from (
        select p2.last_seen_at as ts from public.user_presence p2 where p2.user_id = u.id
        union all select r.recorded_at from public.usage_records r where r.user_id = u.id
        union all select h.created_at from public.file_history h where h.user_id = u.id
      ) s),
      'last_sign_in_at', u.last_sign_in_at,
      'file_history_count', (select count(*) from public.file_history h where h.user_id = u.id),
      'top_tools', coalesce((
        select jsonb_agg(jsonb_build_object('tool_type', t.tool_type, 'count', t.c) order by t.c desc)
        from (select tool_type, count(*)::int as c from public.usage_records where user_id = u.id group by tool_type order by c desc limit 6) t
      ), '[]'::jsonb)
    ),
    'referrals', jsonb_build_object(
      'invited_count', (select count(*) from public.referrals r where r.referrer_id = u.id),
      'completed_count', (select count(*) from public.referrals r where r.referrer_id = u.id and r.status = 'completed'),
      'pending_count', (select count(*) from public.referrals r where r.referrer_id = u.id and r.status in ('pending_verification', 'waiting_first_operation')),
      'total_earned', (select coalesce(sum(reward_credits), 0)::int from public.referrals r where r.referrer_id = u.id and r.status = 'completed'),
      'referred_by', coalesce((
        select jsonb_build_object('referrer_id', r.referrer_id, 'status', r.status, 'created_at', r.created_at, 'completed_at', r.completed_at)
        from public.referrals r where r.invited_id = u.id limit 1
      ), 'null'::jsonb)
    ),
    'grants_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', gh.id, 'tier', gh.tier, 'status', gh.status,
        'grant_state', case
          when gh.revoked_at is not null then 'revoked'
          when gh.expires_at is not null and gh.expires_at <= now() then 'expired'
          else 'active' end,
        'expires_at', gh.expires_at, 'reason', gh.reason,
        'granted_by', gh.granted_by, 'created_at', gh.created_at,
        'revoked_at', gh.revoked_at, 'revoke_reason', gh.revoke_reason
      ) order by gh.created_at desc)
      from public.admin_membership_grants gh where gh.user_id = u.id
    ), '[]'::jsonb),
    'restrictions_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', rh.id, 'kind', rh.kind, 'reason', rh.reason, 'expires_at', rh.expires_at,
        'created_by', rh.created_by, 'created_at', rh.created_at,
        'lifted_at', rh.lifted_at, 'lift_reason', rh.lift_reason,
        'state', case
          when rh.lifted_at is not null then 'lifted'
          when rh.expires_at is not null and rh.expires_at <= now() then 'expired'
          else 'active' end
      ) order by rh.created_at desc)
      from public.account_restrictions rh where rh.user_id = u.id
    ), '[]'::jsonb),
    'audit_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'action', a.action, 'actor_email', a.actor_email,
        'previous_state', a.previous_state, 'new_state', a.new_state,
        'reason', a.reason, 'created_at', a.created_at
      ) order by a.created_at desc)
      from (select * from public.admin_audit_logs where target_user_id = u.id order by created_at desc limit 50) a
    ), '[]'::jsonb)
  ) into v_out
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.plan_entitlements e on e.user_id = u.id
  left join public.admin_membership_grants g
    on g.user_id = u.id and g.revoked_at is null
  where u.id = p_target
  order by g.created_at desc
  limit 1;

  return v_out;
end;
$$;

-- ------------------------------------------------------------- grants listing
create or replace function public.ff_admin_list_grants(p_page int, p_page_size int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_page int := greatest(1, coalesce(p_page, 1));
  v_size int := least(100, greatest(1, coalesce(p_page_size, 20)));
  v_total int;
  v_rows jsonb;
begin
  select count(*)::int into v_total from public.admin_membership_grants;
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v_rows from (
    select
      g.id, g.user_id, g.tier, g.expires_at, g.reason, g.granted_by, g.created_at,
      g.revoked_at, g.revoke_reason,
      case
        when g.revoked_at is not null then 'revoked'
        when g.expires_at is not null and g.expires_at <= now() then 'expired'
        else 'active' end as grant_state,
      u.email, p.username, p.display_name
    from public.admin_membership_grants g
    join auth.users u on u.id = g.user_id
    left join public.profiles p on p.id = g.user_id
    order by g.created_at desc
    limit v_size offset (v_page - 1) * v_size
  ) x;
  return jsonb_build_object(
    'rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_size,
    'total_pages', case when v_total = 0 then 0 else ceil(v_total::numeric / v_size)::int end
  );
end;
$$;

-- ------------------------------------------------------------- restrictions listing
create or replace function public.ff_admin_list_restrictions(p_page int, p_page_size int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_page int := greatest(1, coalesce(p_page, 1));
  v_size int := least(100, greatest(1, coalesce(p_page_size, 20)));
  v_total int;
  v_rows jsonb;
  v_recent jsonb;
begin
  select count(*)::int into v_total from public.account_restrictions r
  where r.lifted_at is null and (r.expires_at is null or r.expires_at > now());

  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v_rows from (
    select
      r.id, r.user_id, r.kind, r.reason, r.expires_at, r.created_by, r.created_at,
      u.email, p.username, p.display_name,
      public.ff_admin_resolved_tier(u.id) as tier
    from public.account_restrictions r
    join auth.users u on u.id = r.user_id
    left join public.profiles p on p.id = r.user_id
    where r.lifted_at is null and (r.expires_at is null or r.expires_at > now())
    order by r.created_at desc
    limit v_size offset (v_page - 1) * v_size
  ) x;

  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v_recent from (
    select r.id, r.user_id, r.kind, r.reason, r.expires_at, r.created_at, r.lifted_at, u.email
    from public.account_restrictions r
    join auth.users u on u.id = r.user_id
    order by r.created_at desc limit 20
  ) x;

  return jsonb_build_object(
    'rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_size,
    'total_pages', case when v_total = 0 then 0 else ceil(v_total::numeric / v_size)::int end,
    'recent', v_recent
  );
end;
$$;

-- ------------------------------------------------------------- privileges
revoke all on function public.ff_admin_is_developer(uuid) from public;
revoke all on function public.ff_admin_paid_tier(uuid) from public;
revoke all on function public.ff_admin_manual_tier(uuid) from public;
revoke all on function public.ff_admin_resolved_tier(uuid) from public;
revoke all on function public.ff_admin_tier_source(uuid) from public;
revoke all on function public.ff_admin_active_restriction(uuid) from public;
revoke all on function public.ff_admin_actor_email(uuid) from public;
revoke all on function public.ff_admin_clean_reason(text) from public;
revoke all on function public.ff_admin_grant_membership(uuid, uuid, text, timestamptz, text) from public;
revoke all on function public.ff_admin_revoke_membership(uuid, uuid, text) from public;
revoke all on function public.ff_admin_restrict_account(uuid, uuid, text, timestamptz, text) from public;
revoke all on function public.ff_admin_lift_restriction(uuid, uuid, text) from public;
revoke all on function public.ff_admin_stats() from public;
revoke all on function public.ff_admin_users(text, text, text, text, text, int, int) from public;
revoke all on function public.ff_admin_user_detail(uuid) from public;
revoke all on function public.ff_admin_list_grants(int, int) from public;
revoke all on function public.ff_admin_list_restrictions(int, int) from public;

grant execute on function public.ff_admin_grant_membership(uuid, uuid, text, timestamptz, text) to service_role;
grant execute on function public.ff_admin_revoke_membership(uuid, uuid, text) to service_role;
grant execute on function public.ff_admin_restrict_account(uuid, uuid, text, timestamptz, text) to service_role;
grant execute on function public.ff_admin_lift_restriction(uuid, uuid, text) to service_role;
grant execute on function public.ff_admin_stats() to service_role;
grant execute on function public.ff_admin_users(text, text, text, text, text, int, int) to service_role;
grant execute on function public.ff_admin_user_detail(uuid) to service_role;
grant execute on function public.ff_admin_list_grants(int, int) to service_role;
grant execute on function public.ff_admin_list_restrictions(int, int) to service_role;
