-- Redeem codes: Pro-days reward type (e.g. PROFINDER = 2 days of Pro).
--
-- Additive migration. Existing credit codes, friend-invitation
-- redemption, the credit ledger and referral rewards are unchanged.
-- A code now carries reward_type:
--   * 'credits'   — awards `credits` bonus credits (existing behaviour,
--                   bonus bucket, never expires, ledger reason
--                   'redeem_code').
--   * 'pro_days'  — awards `reward_days` days of Pro through a genuine
--                   row in admin_membership_grants (the Developer
--                   Control Center manual-grant mechanism): tier 'pro'
--                   with expires_at = redemption time + reward_days.
--                   The shared membership resolver yields Pro until
--                   expiry and then automatically falls back to the
--                   user's previous valid tier. NO plan_entitlements
--                   or payment rows are ever created by a redemption.
--
-- Paid protection mirrors ff_admin_grant_membership: a pro_days
-- redemption by a user with an active genuine paid tier is rejected
-- ('paid_subscription_active') BEFORE anything is recorded, so the
-- code is not consumed and the paid subscription is untouched. The
-- resolver precedence (paid > manual grant) is unchanged as a second
-- line of defence.
--
-- If the user already holds an open manual grant, the redemption
-- extends it (never shortens it, a Team grant stays Team, a permanent
-- grant stays permanent); an expired open grant is superseded
-- (revoked history kept) and replaced. All of this happens inside the
-- same atomic RPC transaction as the redemption record, the
-- uses_count increment and the one-per-user unique constraint.

alter table public.redeem_codes
  add column if not exists reward_type text not null default 'credits',
  add column if not exists reward_days int;

alter table public.redeem_codes
  drop constraint if exists redeem_codes_credits_check;
alter table public.redeem_codes
  add constraint redeem_codes_reward_check check (
    (reward_type = 'credits' and credits > 0 and credits <= 100000 and reward_days is null)
    or (reward_type = 'pro_days' and credits = 0 and reward_days > 0 and reward_days <= 365)
  );

alter table public.redeem_code_redemptions
  add column if not exists reward_type text not null default 'credits',
  add column if not exists days_granted int;

alter table public.redeem_code_redemptions
  drop constraint if exists redeem_code_redemptions_credits_granted_check;
alter table public.redeem_code_redemptions
  add constraint redeem_code_redemptions_reward_check check (
    (reward_type = 'credits' and credits_granted > 0 and days_granted is null)
    or (reward_type = 'pro_days' and credits_granted = 0 and days_granted > 0)
  );

-- ------------------------------------------------------------ redeem a developer code
create or replace function public.ff_redeem_code(p_user uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_code public.redeem_codes%rowtype;
  v_normalized text := upper(trim(coalesce(p_code, '')));
  v_reward_type text;
  v_now timestamptz := now();
  v_redemption_id uuid;
  v_new_expiry timestamptz;
  v_expires timestamptz;
  v_tier text;
  v_grant_id uuid;
  v_existing public.admin_membership_grants%rowtype;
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

  v_reward_type := coalesce(v_code.reward_type, 'credits');

  -- Paid protection (pro_days only): never overwrite, mask or consume
  -- against a genuine paid subscription. Rejected before recording,
  -- so the same user may redeem later once the paid period lapses.
  if v_reward_type = 'pro_days'
     and coalesce(public.ff_admin_paid_tier(p_user), 'free') <> 'free' then
    raise exception 'paid_subscription_active' using errcode = 'P0001';
  end if;

  insert into public.redeem_code_redemptions
    (code_id, user_id, credits_granted, reward_type, days_granted)
  values (
    v_code.id,
    p_user,
    case when v_reward_type = 'pro_days' then 0 else v_code.credits end,
    v_reward_type,
    case when v_reward_type = 'pro_days' then v_code.reward_days else null end
  )
  on conflict (user_id, code_id) do nothing
  returning id into v_redemption_id;
  if v_redemption_id is null then
    raise exception 'already_redeemed' using errcode = 'P0001';
  end if;

  update public.redeem_codes
  set uses_count = uses_count + 1
  where id = v_code.id;

  if v_reward_type <> 'pro_days' then
    insert into public.credit_ledger (user_id, bucket, delta, reason, operation_key)
    values (p_user, 'bonus', v_code.credits, 'redeem_code', 'redeem:' || v_redemption_id::text)
    on conflict (user_id, operation_key) where operation_key is not null do nothing;

    return jsonb_build_object(
      'ok', true, 'kind', 'developer_code',
      'reward_type', 'credits', 'credits', v_code.credits
    );
  end if;

  -- ---------------------------------------------------------- pro_days reward
  -- Genuine manual grant in admin_membership_grants: the resolver
  -- grants Pro until expires_at, then falls back automatically.
  v_new_expiry := v_now + v_code.reward_days * interval '1 day';

  select * into v_existing
  from public.admin_membership_grants
  where user_id = p_user and revoked_at is null
  order by created_at desc
  limit 1
  for update;

  if found and not (v_existing.expires_at is not null and v_existing.expires_at <= v_now) then
    -- Extend the current open grant: never shorten it, Team stays
    -- Team, a permanent (null-expiry) grant stays permanent.
    v_tier := case when v_existing.tier = 'team' then 'team' else 'pro' end;
    v_expires := case
      when v_existing.expires_at is null then null
      else greatest(v_existing.expires_at, v_new_expiry)
    end;
    update public.admin_membership_grants
    set tier = v_tier, expires_at = v_expires
    where id = v_existing.id;
    v_grant_id := v_existing.id;
  else
    if found then
      -- Expired open grant: supersede it (kept as revoked history),
      -- clearing the one-open-grant index before inserting the new one.
      update public.admin_membership_grants
      set status = 'revoked', revoked_at = v_now, revoked_by = v_code.created_by,
          revoke_reason = 'Superseded by redeem code grant'
      where id = v_existing.id;
    end if;
    v_tier := 'pro';
    v_expires := v_new_expiry;
    insert into public.admin_membership_grants
      (user_id, tier, expires_at, reason, granted_by)
    values (
      p_user, 'pro', v_new_expiry,
      'Redeem code ' || v_code.code || ': ' || v_code.reward_days || ' days of Pro',
      v_code.created_by
    )
    returning id into v_grant_id;
  end if;

  return jsonb_build_object(
    'ok', true, 'kind', 'developer_code',
    'reward_type', 'pro_days', 'credits', 0,
    'tier', v_tier, 'days', v_code.reward_days,
    'expires_at', v_expires, 'grant_id', v_grant_id
  );
end;
$$;

revoke all on function public.ff_redeem_code(uuid, text) from public;
grant execute on function public.ff_redeem_code(uuid, text) to service_role;
