-- FileFlow — QR-based payment system, orders, verification & audit
-- Migration: 20261234000000_qr_payment_system.sql
--
-- Security model:
--   * RLS enabled on payment_qr_config and qr_payment_orders.
--   * Regular users can only read their own orders (auth.uid() = user_id).
--   * Payment QR config is read-only for authenticated/anon; modifications
--     are restricted to Developer-gated server routes (service role).
--   * No client write policies: all mutations occur via authenticated Next.js
--     server routes with server-side validation.
--   * Developer authorization is verified on every administrative operation.
--   * Users can NEVER approve their own payments.
--   * Audit records written for all manual verifications, rejections, and config changes.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- payment_qr_config
create table if not exists public.payment_qr_config (
  id text primary key default 'default',
  is_enabled boolean not null default true,
  availability text not null default 'active'
    check (availability in ('active', 'maintenance', 'disabled')),
  qr_image_url text,
  account_display_label text not null default 'FileFlow Pro Subscription',
  payment_instructions text not null default 'Scan this QR code using any UPI app (GPay, PhonePe, Paytm, FamPay, etc.). Complete the payment and enter the 12-digit UPI reference number / UTR below.',
  test_mode_enabled boolean not null default true,
  test_pro_price_inr integer not null default 1,
  live_pro_price_inr integer not null default 699,
  currency text not null default 'INR',
  allowed_test_emails text[] default '{}',
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Seed default configuration if empty
insert into public.payment_qr_config (
  id,
  is_enabled,
  availability,
  qr_image_url,
  account_display_label,
  payment_instructions,
  test_mode_enabled,
  test_pro_price_inr,
  currency
) values (
  'default',
  true,
  'active',
  null, -- Unconfigured initial placeholder until developer provides/uploads QR
  'FileFlow Pro Subscription',
  'Scan this QR code using any UPI app (GPay, PhonePe, Paytm, FamPay, etc.). Complete the payment and enter the 12-digit UPI reference number / UTR below.',
  true,
  1,
  'INR'
) on conflict (id) do nothing;

-- ---------------------------------------------------------------- qr_payment_orders
create table if not exists public.qr_payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  user_email text,
  plan text not null check (plan in ('pro_monthly', 'pro_yearly')),
  amount integer not null check (amount > 0),
  currency text not null default 'INR',
  status text not null default 'awaiting_payment'
    check (status in (
      'not_started',
      'awaiting_payment',
      'submitted',
      'verifying',
      'successful',
      'failed',
      'expired',
      'cancelled',
      'manual_review'
    )),
  mode text not null check (mode in ('test', 'live')),
  transaction_reference text unique,
  payment_method text not null default 'upi_qr',
  verification_source text
    check (verification_source is null or verification_source in ('provider_webhook', 'provider_api', 'developer_manual_review')),
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  admin_notes text check (admin_notes is null or char_length(admin_notes) <= 1000),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists qr_payment_orders_user_created_idx
  on public.qr_payment_orders (user_id, created_at desc);
create index if not exists qr_payment_orders_status_idx
  on public.qr_payment_orders (status);
create index if not exists qr_payment_orders_tx_ref_idx
  on public.qr_payment_orders (transaction_reference)
  where transaction_reference is not null;
create index if not exists qr_payment_orders_order_id_idx
  on public.qr_payment_orders (order_id);

-- Updated_at upkeep trigger
create or replace function public.set_qr_payment_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists qr_payment_orders_set_updated_at on public.qr_payment_orders;
create trigger qr_payment_orders_set_updated_at
  before update on public.qr_payment_orders
  for each row execute function public.set_qr_payment_updated_at();

drop trigger if exists payment_qr_config_set_updated_at on public.payment_qr_config;
create trigger payment_qr_config_set_updated_at
  before update on public.payment_qr_config
  for each row execute function public.set_qr_payment_updated_at();

-- ---------------------------------------------------------------- audit log action check extension
-- Safely allow payment-specific audit log actions in admin_audit_logs if the table exists
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'admin_audit_logs'
  ) then
    alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
    alter table public.admin_audit_logs add constraint admin_audit_logs_action_check check (action in (
      'membership_grant', 'membership_revoke', 'membership_expire_note',
      'account_suspend', 'account_ban', 'account_unsuspend', 'account_unban',
      'payment_verify', 'payment_reject', 'payment_qr_config_update'
    ));
  end if;
end $$;

-- ---------------------------------------------------------------- RLS policies
alter table public.payment_qr_config enable row level security;
alter table public.qr_payment_orders enable row level security;

-- Config: viewable by authenticated users (and anon for public pricing/instructions preview)
drop policy if exists "QR config is viewable by all" on public.payment_qr_config;
create policy "QR config is viewable by all"
  on public.payment_qr_config for select to authenticated, anon
  using (true);

-- Orders: owners can read their own orders. NO client writes.
drop policy if exists "QR orders are viewable by their owner" on public.qr_payment_orders;
create policy "QR orders are viewable by their owner"
  on public.qr_payment_orders for select to authenticated
  using (auth.uid() = user_id);

-- Privileges: revoke all write permissions from client roles
revoke all on public.payment_qr_config from anon, authenticated;
revoke all on public.qr_payment_orders from anon, authenticated;

grant select on public.payment_qr_config to authenticated, anon;
grant select on public.qr_payment_orders to authenticated;
-- Writes happen exclusively via service role in server routes after verification.
