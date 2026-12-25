-- Redeem codes: developer-created credit codes + friend invitation redemption
-- via Settings. Service-role only, like the rest of the credits system.
-- Rewards always land in the bonus bucket (never expire) through the
-- credit_ledger with unique operation_keys, so duplicate claims can
-- never double-credit. All checks that can race (use limits, one claim
-- per user, one attribution per invitee) are enforced inside the RPCs
-- under row locks / unique constraints.

-- allow the new ledger reason for developer-code grants
alter table public.credit_ledger
  drop constraint if exists credit_ledger_reason_check;
alter table public.credit_ledger
  add constraint credit_ledger_reason_check
  check (reason in ('consume', 'referral_reward', 'reserve', 'release', 'redeem_code'));

create table if not exists public.redeem_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  credits int not null check (credits > 0 and credits <= 100000),
  max_uses int not null check (max_uses >= 1 and max_uses <= 1000000),
  uses_count int not null default 0 check (uses_count >= 0),
  expires_at timestamptz,
  disabled_at timestamptz,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (uses_count <= max_uses)
);

create table if not exists public.redeem_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.redeem_codes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  credits_granted int not null check (credits_granted > 0),
  created_at timestamptz not null default now(),
  unique (user_id, code_id)
);
create index if not exists redeem_code_redemptions_code_idx
  on public.redeem_code_redemptions (code_id, created_at desc);
create index if not exists redeem_codes_creator_idx
  on public.redeem_codes (created_by, created_at desc);

alter table public.redeem_codes enable row level security;
alter table public.redeem_code_redemptions enable row level security;
revoke all on public.redeem_codes from anon, authenticated;
revoke all on public.redeem_code_redemptions from anon, authenticated;
grant all on public.redeem_codes to service_role;
grant all on public.redeem_code_redemptions to service_role;

-- ------------------------------------------------------------ redeem a developer code
create or replace function public.ff_redeem_code(p_user uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code public.redeem_codes%rowtype;
  v_normalized text := upper(trim(coalesce(p_code, '')));
  v_redemption_id uuid;
begin
  if p_user is null or v_normalized = '' then
    raise exception 'invalid_code' using errcode = 'P0001';
  end if;
  select * into v_code from public.redeem_codes where code = v_normalized for update;
  if not found then
    raise exception 'invalid_code' using errcode = 'P0001';
  end if;
  if v_code.disabled_at is not null then
    raise exception 'code_disabled' using errcode = 'P0001';
  end if;
  if v_code.expires_at is not null and v_code.expires_at <= now() then
    raise exception 'code_expired' using errcode = 'P0001';
  end if;
  if v_code.created_by = p_user then
    raise exception 'cannot_redeem_own_code' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.redeem_code_redemptions
             where code_id = v_code.id and user_id = p_user) then
    raise exception 'already_redeemed' using errcode = 'P0001';
  end if;
  if v_code.uses_count >= v_code.max_uses then
    raise exception 'code_exhausted' using errcode = 'P0001';
  end if;

  insert into public.redeem_code_redemptions (code_id, user_id, credits_granted)
  values (v_code.id, p_user, v_code.credits)
  on conflict (user_id, code_id) do nothing
  returning id into v_redemption_id;
  if v_redemption_id is null then
    raise exception 'already_redeemed' using errcode = 'P0001';
  end if;

  update public.redeem_codes
  set uses_count = uses_count + 1
  where id = v_code.id;

  insert into public.credit_ledger (user_id, bucket, delta, reason, operation_key)
  values (p_user, 'bonus', v_code.credits, 'redeem_code', 'redeem:' || v_redemption_id::text)
  on conflict (user_id, operation_key) where operation_key is not null do nothing;

  return jsonb_build_object('ok', true, 'kind', 'developer_code', 'credits', v_code.credits);
end;
$$;

-- ------------------------------------------------- redeem a friend invitation code
-- Atomic: creates the completed referral, credits the invitee 20 bonus
-- credits and the inviter the existing 40, and notifies the inviter.
-- The API route must already have verified the claimer's email; the
-- referred_by attribution is the referrals row itself (invited_id unique).
create or replace function public.ff_redeem_referral_code(p_user uuid, p_inviter uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_normalized text := upper(trim(coalesce(p_code, '')));
  v_referral_id uuid;
begin
  if p_user is null or p_inviter is null or v_normalized = '' then
    raise exception 'invalid_code' using errcode = 'P0001';
  end if;
  if p_user = p_inviter then
    raise exception 'self_referral' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.referrals where invited_id = p_user) then
    raise exception 'already_redeemed' using errcode = 'P0001';
  end if;

  insert into public.referrals (referrer_id, invited_id, referral_code, status, reward_credits, completed_at)
  values (p_inviter, p_user, v_normalized, 'completed', 40, now())
  on conflict (invited_id) do nothing
  returning id into v_referral_id;
  if v_referral_id is null then
    raise exception 'already_redeemed' using errcode = 'P0001';
  end if;

  insert into public.credit_ledger (user_id, bucket, delta, reason, operation_key)
  values (p_user, 'bonus', 20, 'referral_reward', 'referral_invitee:' || v_referral_id::text)
  on conflict (user_id, operation_key) where operation_key is not null do nothing;

  insert into public.credit_ledger (user_id, bucket, delta, reason, operation_key)
  values (p_inviter, 'bonus', 40, 'referral_reward', 'referral:' || v_referral_id::text)
  on conflict (user_id, operation_key) where operation_key is not null do nothing;

  insert into public.notifications (user_id, type, title, body, actor_id, entity_id)
  values (
    p_inviter,
    'referral_completed',
    'You earned 40 bonus credits',
    'A friend you invited redeemed your invitation code in Settings. Bonus credits never expire.',
    p_user,
    v_referral_id
  );

  return jsonb_build_object(
    'ok', true, 'kind', 'referral',
    'invitee_credits', 20, 'inviter_credits', 40,
    'referral_id', v_referral_id
  );
end;
$$;

revoke all on function public.ff_redeem_code(uuid, text) from public;
revoke all on function public.ff_redeem_referral_code(uuid, uuid, text) from public;
grant execute on function public.ff_redeem_code(uuid, text) to service_role;
grant execute on function public.ff_redeem_referral_code(uuid, uuid, text) to service_role;
