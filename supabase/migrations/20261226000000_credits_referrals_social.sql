-- FileFlow — credits, referrals, friends, chat, file sharing, notifications
-- (2026-12-26 expansion). Additive migration: existing tables, subscriptions,
-- payments and profiles data are preserved.
--
-- Credit model (server-authoritative):
--   * Free users receive 20 DAILY credits each UTC day (no rollover).
--   * Referral bonus credits (+40 per completed referral) never expire and
--     are tracked separately in credit_ledger bucket='bonus'.
--   * Processing cost is estimated by the server (lib/credits/pricing.ts)
--     and RESERVED before work starts; settle consumes daily first, then
--     bonus; refund releases the hold. Holds live on
--     processing_reservations.status='reserved' (15-minute expiry).
--   * All balance mutations happen inside the ff_* PL/pgSQL functions below
--     (row locks + idempotency keys) and are callable ONLY by service_role.
--     Clients can SELECT their own rows (RLS) but can never write credits.
--
-- Social graph: friendships are stored once per unordered pair
-- (user_low < user_high). Chat is strictly 1:1 between accepted friends.
-- Shared files live in the private `shared-files` Storage bucket and are
-- served only via short-lived signed URLs after API authorization.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------ profiles ext
alter table public.profiles
  add column if not exists username text,
  add column if not exists referral_code text,
  add column if not exists avatar_id text not null default 'free-default';

create or replace function public.ff_slugify(input text)
returns text language sql immutable as $$
  select nullif(
    regexp_replace(lower(coalesce(input, '')), '[^a-z0-9_]+', '_', 'g'),
    ''
  );
$$;

create or replace function public.ff_make_referral_code()
returns text language plpgsql as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
  tries int := 0;
begin
  loop
    tries := tries + 1;
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles p where p.referral_code = code);
    if tries > 50 then raise exception 'could not generate referral code'; end if;
  end loop;
  return code;
end;
$$;

-- Backfill usernames / referral codes for existing profiles.
do $$
declare
  r record;
  base text;
  candidate text;
  suffix int;
begin
  for r in select id, display_name, username, referral_code from public.profiles where username is null or referral_code is null loop
    if r.username is null then
      base := coalesce(public.ff_slugify(r.display_name), 'user');
      base := left(base, 18);
      candidate := base || '_' || substr(md5(r.id::text), 1, 5);
      suffix := 0;
      while exists (select 1 from public.profiles p where p.username = candidate) loop
        suffix := suffix + 1;
        candidate := base || '_' || substr(md5(r.id::text || suffix::text), 1, 5);
      end loop;
      update public.profiles set username = candidate where id = r.id;
    end if;
    if r.referral_code is null then
      update public.profiles set referral_code = public.ff_make_referral_code() where id = r.id;
    end if;
  end loop;
end;
$$;

drop index if exists public.profiles_username_key;
create unique index profiles_username_key on public.profiles (username);
drop index if exists public.profiles_referral_code_key;
create unique index profiles_referral_code_key on public.profiles (referral_code);

alter table public.profiles
  add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9][a-z0-9_]{2,23}$');

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  suffix int := 0;
begin
  base := coalesce(
    public.ff_slugify(new.raw_user_meta_data ->> 'display_name'),
    public.ff_slugify(split_part(coalesce(new.email, ''), '@', 1)),
    'user'
  );
  base := left(base, 18);
  candidate := base || '_' || substr(md5(new.id::text), 1, 5);
  while exists (select 1 from public.profiles p where p.username = candidate) loop
    suffix := suffix + 1;
    candidate := base || '_' || substr(md5(new.id::text || suffix::text), 1, 5);
  end loop;
  insert into public.profiles (id, display_name, username, referral_code)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'display_name', ''),
    candidate,
    public.ff_make_referral_code()
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ------------------------------------------------------------- credits core
create table if not exists public.credit_daily_allocations (
  user_id uuid not null references auth.users (id) on delete cascade,
  credit_date date not null,
  granted int not null default 20 check (granted > 0),
  primary key (user_id, credit_date)
);

create table if not exists public.processing_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tool_type text not null,
  estimated_cost int not null check (estimated_cost > 0),
  daily_hold int not null default 0 check (daily_hold >= 0),
  bonus_hold int not null default 0 check (bonus_hold >= 0),
  breakdown jsonb not null default '[]'::jsonb,
  status text not null default 'reserved'
    check (status in ('reserved', 'consumed', 'refunded', 'expired')),
  idempotency_key text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  settled_at timestamptz,
  check (daily_hold + bonus_hold = estimated_cost),
  unique (user_id, idempotency_key)
);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  reservation_id uuid references public.processing_reservations (id) on delete set null,
  bucket text not null check (bucket in ('daily', 'bonus')),
  delta int not null,
  reason text not null check (reason in ('consume', 'referral_reward', 'reserve', 'release')),
  tool_type text,
  breakdown jsonb,
  operation_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists credit_ledger_op_key
  on public.credit_ledger (user_id, operation_key)
  where operation_key is not null;
create index if not exists credit_ledger_user_created_idx
  on public.credit_ledger (user_id, created_at desc);
create index if not exists processing_resv_user_created_idx
  on public.processing_reservations (user_id, created_at desc);

-- --------------------------------------------------------------- referrals
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users (id) on delete cascade,
  invited_id uuid not null unique references auth.users (id) on delete cascade,
  referral_code text not null,
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'waiting_first_operation', 'completed', 'rejected')),
  reward_credits int not null default 40 check (reward_credits = 40),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check (referrer_id <> invited_id)
);
create index if not exists referrals_referrer_idx
  on public.referrals (referrer_id, created_at desc);

-- ------------------------------------------------------------------ social
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references auth.users (id) on delete cascade,
  user_high uuid not null references auth.users (id) on delete cascade,
  requester_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_low < user_high),
  check (requester_id = user_low or requester_id = user_high),
  unique (user_low, user_high)
);

create table if not exists public.blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.user_presence (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);

create table if not exists public.file_shares (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  storage_path text not null unique,
  filename text not null check (char_length(filename) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  status text not null default 'uploading'
    check (status in ('uploading', 'active', 'revoked', 'expired')),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists file_shares_recipient_idx
  on public.file_shares (recipient_id, created_at desc);
create index if not exists file_shares_sender_idx
  on public.file_shares (sender_id, created_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text check (body is null or char_length(body) between 1 and 4000),
  attachment_share_id uuid references public.file_shares (id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (body is not null or attachment_share_id is not null)
);
create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  actor_id uuid references auth.users (id) on delete set null,
  entity_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id) where is_read = false;

create table if not exists public.moderation_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_id uuid not null references auth.users (id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  check (reporter_id <> reported_id)
);

-- --------------------------------------------------------------------- RLS
alter table public.credit_daily_allocations enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.processing_reservations enable row level security;
alter table public.referrals enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.user_presence enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.file_shares enable row level security;
alter table public.notifications enable row level security;
alter table public.moderation_reports enable row level security;

create policy "Allocations viewable by owner" on public.credit_daily_allocations
  for select to authenticated using (auth.uid() = user_id);
create policy "Ledger viewable by owner" on public.credit_ledger
  for select to authenticated using (auth.uid() = user_id);
create policy "Reservations viewable by owner" on public.processing_reservations
  for select to authenticated using (auth.uid() = user_id);
create policy "Referrals viewable by participants" on public.referrals
  for select to authenticated
  using (auth.uid() = referrer_id or auth.uid() = invited_id);
create policy "Friendships viewable by participants" on public.friendships
  for select to authenticated
  using (auth.uid() = user_low or auth.uid() = user_high);
create policy "Blocks viewable by blocker" on public.blocks
  for select to authenticated using (auth.uid() = blocker_id);
create policy "Presence viewable by owner" on public.user_presence
  for select to authenticated using (auth.uid() = user_id);
create policy "Presence insert own" on public.user_presence
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Presence update own" on public.user_presence
  for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Conversations viewable by participants" on public.conversations
  for select to authenticated
  using (auth.uid() = user_a or auth.uid() = user_b);
create policy "Messages viewable by participants" on public.messages
  for select to authenticated
  using (exists (
    select 1 from public.conversations c
    where c.id = conversation_id and (auth.uid() = c.user_a or auth.uid() = c.user_b)
  ));
create policy "Shares viewable by participants" on public.file_shares
  for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);
create policy "Notifications viewable by owner" on public.notifications
  for select to authenticated using (auth.uid() = user_id);
create policy "Notifications update own" on public.notifications
  for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Reports viewable by reporter" on public.moderation_reports
  for select to authenticated using (auth.uid() = reporter_id);

revoke all on public.credit_daily_allocations, public.credit_ledger,
  public.processing_reservations, public.referrals, public.friendships,
  public.blocks, public.user_presence, public.conversations, public.messages,
  public.file_shares, public.notifications, public.moderation_reports
  from anon;
grant select on public.credit_daily_allocations, public.credit_ledger,
  public.processing_reservations, public.referrals, public.friendships,
  public.user_presence, public.conversations, public.messages,
  public.file_shares, public.notifications from authenticated;
grant select, insert on public.blocks from authenticated;
grant select, insert on public.moderation_reports from authenticated;
grant insert, update on public.user_presence from authenticated;
grant update (is_read) on public.notifications to authenticated;

-- ---------------------------------------------------------- credit RPCs
-- Callable ONLY by service_role (revoked from everyone else below).

create or replace function public.ff_expire_reservations(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.processing_reservations
  set status = 'expired'
  where user_id = p_user and status = 'reserved' and expires_at < now();
end;
$$;

create or replace function public.ff_credit_status(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'utc')::date;
  granted int;
  daily_consumed int;
  daily_holds int;
  bonus_holds int;
  bonus_balance int;
  recent jsonb;
begin
  perform public.ff_expire_reservations(p_user);
  insert into public.credit_daily_allocations (user_id, credit_date, granted)
  values (p_user, today, 20)
  on conflict (user_id, credit_date) do nothing;
  select granted into granted
  from public.credit_daily_allocations
  where user_id = p_user and credit_date = today;

  select coalesce(-sum(delta), 0)::int into daily_consumed
  from public.credit_ledger
  where user_id = p_user and bucket = 'daily' and reason = 'consume'
    and (created_at at time zone 'utc')::date = today;

  select coalesce(sum(daily_hold), 0)::int, coalesce(sum(bonus_hold), 0)::int
  into daily_holds, bonus_holds
  from public.processing_reservations
  where user_id = p_user and status = 'reserved';

  select coalesce(sum(delta), 0)::int - bonus_holds into bonus_balance
  from public.credit_ledger
  where user_id = p_user and bucket = 'bonus';

  select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc), '[]'::jsonb)
  into recent
  from (
    select id, bucket, delta, reason, tool_type, created_at
    from public.credit_ledger
    where user_id = p_user
    order by created_at desc
    limit 10
  ) x;

  return jsonb_build_object(
    'daily_granted', granted,
    'daily_consumed_today', daily_consumed,
    'daily_remaining', greatest(0, granted - daily_consumed - daily_holds),
    'daily_held', daily_holds,
    'bonus_balance', greatest(0, bonus_balance),
    'bonus_held', bonus_holds,
    'next_reset_at', (today + 1)::timestamp at time zone 'utc',
    'recent_transactions', recent
  );
end;
$$;

create or replace function public.ff_reserve_credits(
  p_user uuid, p_tool text, p_cost int, p_breakdown jsonb, p_key text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'utc')::date;
  granted int;
  daily_consumed int;
  daily_holds int;
  bonus_holds int;
  bonus_balance int;
  daily_remaining int;
  daily_hold int;
  bonus_hold int;
  res_id uuid;
  existing public.processing_reservations%rowtype;
begin
  if p_cost is null or p_cost <= 0 then
    raise exception 'invalid_cost' using errcode = 'P0001';
  end if;

  if p_key is not null then
    select * into existing from public.processing_reservations
    where user_id = p_user and idempotency_key = p_key;
    if found then
      return jsonb_build_object(
        'reservation_id', existing.id,
        'cost', existing.estimated_cost,
        'daily_hold', existing.daily_hold,
        'bonus_hold', existing.bonus_hold,
        'status', existing.status,
        'idempotent', true
      );
    end if;
  end if;

  perform public.ff_expire_reservations(p_user);

  insert into public.credit_daily_allocations (user_id, credit_date, granted)
  values (p_user, today, 20)
  on conflict (user_id, credit_date) do nothing;
  -- Lock the allocation row: serializes concurrent reserves per user/day.
  select granted into granted
  from public.credit_daily_allocations
  where user_id = p_user and credit_date = today
  for update;

  select coalesce(-sum(delta), 0)::int into daily_consumed
  from public.credit_ledger
  where user_id = p_user and bucket = 'daily' and reason = 'consume'
    and (created_at at time zone 'utc')::date = today;

  select coalesce(sum(daily_hold), 0)::int, coalesce(sum(bonus_hold), 0)::int
  into daily_holds, bonus_holds
  from public.processing_reservations
  where user_id = p_user and status = 'reserved';

  select coalesce(sum(delta), 0)::int - bonus_holds into bonus_balance
  from public.credit_ledger
  where user_id = p_user and bucket = 'bonus';

  daily_remaining := greatest(0, granted - daily_consumed - daily_holds);
  daily_hold := least(p_cost, daily_remaining);
  bonus_hold := p_cost - daily_hold;

  if bonus_hold > greatest(0, bonus_balance) then
    raise exception 'insufficient_credits' using errcode = 'P0001';
  end if;

  insert into public.processing_reservations
    (user_id, tool_type, estimated_cost, daily_hold, bonus_hold, breakdown, idempotency_key)
  values (p_user, p_tool, p_cost, daily_hold, bonus_hold, coalesce(p_breakdown, '[]'::jsonb), p_key)
  returning id into res_id;

  if daily_hold > 0 then
    insert into public.credit_ledger (user_id, reservation_id, bucket, delta, reason, tool_type, breakdown, operation_key)
    values (p_user, res_id, 'daily', 0, 'reserve', p_tool, p_breakdown,
            case when p_key is not null then p_key || ':reserve:daily' end);
  end if;
  if bonus_hold > 0 then
    insert into public.credit_ledger (user_id, reservation_id, bucket, delta, reason, tool_type, breakdown, operation_key)
    values (p_user, res_id, 'bonus', 0, 'reserve', p_tool, p_breakdown,
            case when p_key is not null then p_key || ':reserve:bonus' end);
  end if;

  return jsonb_build_object(
    'reservation_id', res_id,
    'cost', p_cost,
    'daily_hold', daily_hold,
    'bonus_hold', bonus_hold,
    'daily_remaining', daily_remaining - daily_hold,
    'bonus_balance', greatest(0, bonus_balance) - bonus_hold,
    'idempotent', false
  );
end;
$$;

create or replace function public.ff_settle_reservation(p_reservation uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.processing_reservations%rowtype;
begin
  select * into r from public.processing_reservations
  where id = p_reservation for update;
  if not found or r.user_id <> p_user then
    raise exception 'reservation_not_found' using errcode = 'P0001';
  end if;
  if r.status = 'consumed' then
    return jsonb_build_object('status', 'consumed', 'duplicate', true, 'cost', r.estimated_cost);
  end if;
  if r.status <> 'reserved' then
    raise exception 'reservation_not_active' using errcode = 'P0001';
  end if;
  if r.expires_at < now() then
    update public.processing_reservations set status = 'expired' where id = r.id;
    raise exception 'reservation_expired' using errcode = 'P0001';
  end if;

  if r.daily_hold > 0 then
    insert into public.credit_ledger (user_id, reservation_id, bucket, delta, reason, tool_type, breakdown, operation_key)
    values (p_user, r.id, 'daily', -r.daily_hold, 'consume', r.tool_type, r.breakdown,
            'reservation:' || r.id::text || ':consume:daily');
  end if;
  if r.bonus_hold > 0 then
    insert into public.credit_ledger (user_id, reservation_id, bucket, delta, reason, tool_type, breakdown, operation_key)
    values (p_user, r.id, 'bonus', -r.bonus_hold, 'consume', r.tool_type, r.breakdown,
            'reservation:' || r.id::text || ':consume:bonus');
  end if;

  update public.processing_reservations
  set status = 'consumed', settled_at = now()
  where id = r.id;

  return jsonb_build_object('status', 'consumed', 'duplicate', false, 'cost', r.estimated_cost);
end;
$$;

create or replace function public.ff_refund_reservation(p_reservation uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.processing_reservations%rowtype;
begin
  select * into r from public.processing_reservations
  where id = p_reservation for update;
  if not found or r.user_id <> p_user then
    raise exception 'reservation_not_found' using errcode = 'P0001';
  end if;
  if r.status = 'refunded' then
    return jsonb_build_object('status', 'refunded', 'duplicate', true);
  end if;
  if r.status = 'consumed' then
    raise exception 'reservation_consumed' using errcode = 'P0001';
  end if;
  if r.status = 'expired' then
    return jsonb_build_object('status', 'expired', 'duplicate', false);
  end if;

  if r.daily_hold > 0 then
    insert into public.credit_ledger (user_id, reservation_id, bucket, delta, reason, tool_type, breakdown)
    values (p_user, r.id, 'daily', 0, 'release', r.tool_type, r.breakdown);
  end if;
  if r.bonus_hold > 0 then
    insert into public.credit_ledger (user_id, reservation_id, bucket, delta, reason, tool_type, breakdown)
    values (p_user, r.id, 'bonus', 0, 'release', r.tool_type, r.breakdown);
  end if;

  update public.processing_reservations set status = 'refunded' where id = r.id;
  return jsonb_build_object('status', 'refunded', 'duplicate', false);
end;
$$;

create or replace function public.ff_grant_referral_reward(p_referral uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ref public.referrals%rowtype;
begin
  select * into ref from public.referrals where id = p_referral for update;
  if not found then
    raise exception 'referral_not_found' using errcode = 'P0001';
  end if;
  if ref.status = 'completed' then
    return jsonb_build_object('granted', false, 'duplicate', true, 'credits', 40);
  end if;

  insert into public.credit_ledger (user_id, bucket, delta, reason, operation_key)
  values (ref.referrer_id, 'bonus', 40, 'referral_reward', 'referral:' || ref.id::text)
  on conflict (user_id, operation_key) where operation_key is not null do nothing;

  update public.referrals
  set status = 'completed', completed_at = now()
  where id = ref.id;

  insert into public.notifications (user_id, type, title, body, actor_id, entity_id)
  values (
    ref.referrer_id,
    'referral_completed',
    'You earned 40 bonus credits',
    'A friend you invited completed their first FileFlow operation. Bonus credits never expire.',
    ref.invited_id,
    ref.id
  );

  return jsonb_build_object('granted', true, 'duplicate', false, 'credits', 40);
end;
$$;

revoke all on function public.ff_expire_reservations(uuid) from public;
revoke all on function public.ff_credit_status(uuid) from public;
revoke all on function public.ff_reserve_credits(uuid, text, int, jsonb, text) from public;
revoke all on function public.ff_settle_reservation(uuid, uuid) from public;
revoke all on function public.ff_refund_reservation(uuid, uuid) from public;
revoke all on function public.ff_grant_referral_reward(uuid) from public;
grant execute on function public.ff_expire_reservations(uuid) to service_role;
grant execute on function public.ff_credit_status(uuid) to service_role;
grant execute on function public.ff_reserve_credits(uuid, text, int, jsonb, text) to service_role;
grant execute on function public.ff_settle_reservation(uuid, uuid) to service_role;
grant execute on function public.ff_refund_reservation(uuid, uuid) to service_role;
grant execute on function public.ff_grant_referral_reward(uuid) to service_role;

-- -------------------------------------------------- shared-files bucket
insert into storage.buckets (id, name, public)
values ('shared-files', 'shared-files', false)
on conflict (id) do nothing;

drop policy if exists "shared-files read participants" on storage.objects;
create policy "shared-files read participants"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'shared-files'
    and exists (
      select 1 from public.file_shares s
      where s.storage_path = objects.name
        and s.status = 'active'
        and (s.sender_id = auth.uid() or s.recipient_id = auth.uid())
    )
  );

drop policy if exists "shared-files upload sender" on storage.objects;
create policy "shared-files upload sender"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'shared-files'
    and exists (
      select 1 from public.file_shares s
      where s.storage_path = objects.name
        and s.sender_id = auth.uid()
        and s.status = 'uploading'
    )
  );

drop policy if exists "shared-files delete sender" on storage.objects;
create policy "shared-files delete sender"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'shared-files'
    and exists (
      select 1 from public.file_shares s
      where s.storage_path = objects.name
        and s.sender_id = auth.uid()
    )
  );

-- Realtime for chat delivery (RLS-gated for authenticated subscribers).
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
end;
$$;
