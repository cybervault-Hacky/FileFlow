-- FileFlow — subscriptions, payments, usage & entitlements (payments phase)
-- Apply with either:
--   * Supabase Dashboard -> SQL Editor -> paste this whole file -> Run, or
--   * Supabase CLI: supabase db push (after `supabase link`)
--
-- Security model:
--   * Every table has RLS enabled with owner-only SELECT for signed-in users.
--   * payments / subscriptions / plan_entitlements have NO client write
--     policies at all: only the server-side service-role client (used by
--     /api/payments/* after Razorpay signature verification) may write.
--     A browser response can therefore never activate Pro by itself.
--   * usage_records is written only by POST /api/usage (service role,
--     after server-side limit checks). Clients may read their own rows.
--   * Payment secrets are NEVER stored here — only Razorpay ids, amounts,
--     statuses and the test/live mode. Credentials live in env vars only.
--
-- Privacy: payments store ids/amounts/status only (no card data — Razorpay
-- holds that). Usage records store tool type + timestamp only.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------ plan_entitlements
-- Materialised current entitlement per user (one row max). Written only by
-- the verified server-side payment processor. Absence of a row = Free.
create table if not exists public.plan_entitlements (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free'
    check (plan in ('free', 'pro_monthly', 'pro_yearly')),
  status text not null default 'expired'
    check (status in ('active', 'expired', 'cancelled', 'refunded')),
  mode text check (mode is null or mode in ('test', 'live')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  source_payment_id uuid,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  razorpay_payment_id text unique,
  razorpay_order_id text not null unique,
  razorpay_subscription_id text,
  plan text not null check (plan in ('pro_monthly', 'pro_yearly')),
  amount_cents bigint not null check (amount_cents >= 0),
  currency text not null default 'USD',
  status text not null default 'created'
    check (status in ('created', 'authorized', 'captured', 'failed', 'refunded', 'partially_refunded')),
  mode text not null check (mode in ('test', 'live')),
  method text,
  failure_reason text,
  webhook_event_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payments_user_created_idx
  on public.payments (user_id, created_at desc);
create index if not exists payments_subscription_idx
  on public.payments (razorpay_subscription_id)
  where razorpay_subscription_id is not null;

-- -------------------------------------------------------------- subscriptions
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  razorpay_subscription_id text unique,
  plan text not null check (plan in ('pro_monthly', 'pro_yearly')),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'cancelled', 'completed', 'expired', 'refunded')),
  mode text not null check (mode in ('test', 'live')),
  current_period_start timestamptz not null,
  current_period_end timestamptz not null,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_user_idx
  on public.subscriptions (user_id, current_period_end desc);

-- -------------------------------------------------------------- usage_records
create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tool_type text not null check (char_length(tool_type) between 1 and 64),
  recorded_at timestamptz not null default now()
);

create index if not exists usage_records_user_recorded_idx
  on public.usage_records (user_id, recorded_at desc);

-- ------------------------------------------------------------ updated_at upkeep
create or replace function public.set_payments_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists payments_set_updated_at on public.payments;
create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_payments_updated_at();

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_payments_updated_at();

drop trigger if exists plan_entitlements_set_updated_at on public.plan_entitlements;
create trigger plan_entitlements_set_updated_at
  before update on public.plan_entitlements
  for each row execute function public.set_payments_updated_at();

-- Link entitlements to their source payment (added after payments exists).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'plan_entitlements_source_payment_fk'
  ) then
    alter table public.plan_entitlements
      add constraint plan_entitlements_source_payment_fk
      foreign key (source_payment_id) references public.payments (id) on delete set null;
  end if;
end $$;

-- --------------------------------------------------------------------- RLS
alter table public.plan_entitlements enable row level security;
alter table public.payments enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_records enable row level security;

-- plan_entitlements: owner may READ their entitlement. No write policies —
-- only the service-role server processor writes (bypasses RLS).
drop policy if exists "Entitlements are viewable by their owner" on public.plan_entitlements;
create policy "Entitlements are viewable by their owner"
  on public.plan_entitlements for select to authenticated
  using (auth.uid() = user_id);

-- payments: owner may READ their payments. No client writes, ever.
drop policy if exists "Payments are viewable by their owner" on public.payments;
create policy "Payments are viewable by their owner"
  on public.payments for select to authenticated
  using (auth.uid() = user_id);

-- subscriptions: owner may READ their subscriptions. No client writes.
drop policy if exists "Subscriptions are viewable by their owner" on public.subscriptions;
create policy "Subscriptions are viewable by their owner"
  on public.subscriptions for select to authenticated
  using (auth.uid() = user_id);

-- usage_records: owner may READ their usage. Writes happen only through
-- POST /api/usage (service role, after server limit checks).
drop policy if exists "Usage records are viewable by their owner" on public.usage_records;
create policy "Usage records are viewable by their owner"
  on public.usage_records for select to authenticated
  using (auth.uid() = user_id);

-- ------------------------------------------------------------- privileges
revoke all on public.plan_entitlements from anon;
revoke all on public.payments from anon;
revoke all on public.subscriptions from anon;
revoke all on public.usage_records from anon;

grant select on public.plan_entitlements to authenticated;
grant select on public.payments to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.usage_records to authenticated;
-- Deliberately NO insert/update/delete grants for authenticated on
-- payments/subscriptions/plan_entitlements/usage_records.
