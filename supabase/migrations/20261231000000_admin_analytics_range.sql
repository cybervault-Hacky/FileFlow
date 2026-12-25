-- Developer Control Center — range-parameterised analytics series.
--
-- ff_admin_stats() (migration 20261229) serves the Overview tab's
-- fixed all-time totals + 30-day series. The Analytics tab needs the
-- same genuine data over a selectable range (7 / 30 / 90 days) with
-- previous-period comparison, a credits-consumed daily series, a
-- referral-rewards daily series, a tool breakdown for the window,
-- and an image/PDF/other category split. This RPC computes exactly
-- that from the real tables (auth.users, usage_records,
-- credit_ledger) with the same UTC-day, zero-filled conventions as
-- ff_admin_stats — nothing is invented, sampled or simulated.
--
-- Read-only and service-role-only, called exclusively by
-- GET /api/admin/analytics after requireControlCenterDeveloper().
-- p_days is defensively clamped to the supported set in SQL as well
-- as validated in the API route (lib/admin/validate.ts).

create or replace function public.ff_admin_analytics(p_days int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := case when p_days in (7, 30, 90) then p_days else 30 end;
  v_today date := (now() at time zone 'utc')::date;
  v_start date := v_today - (v_days - 1);
  v_prev_start date := v_start - v_days;
  v_prev_end date := v_start - 1;
  ops_series jsonb;
  reg_series jsonb;
  credits_series jsonb;
  referrals_series jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'count', x.c) order by x.d), '[]'::jsonb) into ops_series from (
    select d::date as d, count(r.id)::int as c
    from generate_series(v_start, v_today, interval '1 day') d
    left join public.usage_records r
      on (r.recorded_at at time zone 'utc')::date = d::date
    group by d::date
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'count', x.c) order by x.d), '[]'::jsonb) into reg_series from (
    select d::date as d, count(u.id)::int as c
    from generate_series(v_start, v_today, interval '1 day') d
    left join auth.users u on (u.created_at at time zone 'utc')::date = d::date
    group by d::date
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'count', x.c) order by x.d), '[]'::jsonb) into credits_series from (
    select d::date as d, coalesce(-sum(l.delta), 0)::bigint as c
    from generate_series(v_start, v_today, interval '1 day') d
    left join public.credit_ledger l
      on (l.created_at at time zone 'utc')::date = d::date
     and l.reason = 'consume' and l.delta < 0
    group by d::date
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('date', x.d, 'count', x.c) order by x.d), '[]'::jsonb) into referrals_series from (
    select d::date as d, coalesce(sum(l.delta), 0)::bigint as c
    from generate_series(v_start, v_today, interval '1 day') d
    left join public.credit_ledger l
      on (l.created_at at time zone 'utc')::date = d::date
     and l.reason = 'referral_reward' and l.delta > 0
    group by d::date
  ) x;

  return jsonb_build_object(
    'generated_at', now(),
    'days', v_days,
    'operations', ops_series,
    'registrations', reg_series,
    'credits_consumed_series', credits_series,
    'referral_rewards_series', referrals_series,
    'totals', jsonb_build_object(
      'operations', (select count(*) from public.usage_records where (recorded_at at time zone 'utc')::date >= v_start and (recorded_at at time zone 'utc')::date <= v_today),
      'registrations', (select count(*) from auth.users where (created_at at time zone 'utc')::date >= v_start and (created_at at time zone 'utc')::date <= v_today),
      'credits_consumed', (select coalesce(-sum(delta), 0) from public.credit_ledger where reason = 'consume' and delta < 0 and (created_at at time zone 'utc')::date >= v_start and (created_at at time zone 'utc')::date <= v_today),
      'referral_rewards', (select coalesce(sum(delta), 0) from public.credit_ledger where reason = 'referral_reward' and delta > 0 and (created_at at time zone 'utc')::date >= v_start and (created_at at time zone 'utc')::date <= v_today)
    ),
    'previous', jsonb_build_object(
      'operations', (select count(*) from public.usage_records where (recorded_at at time zone 'utc')::date >= v_prev_start and (recorded_at at time zone 'utc')::date <= v_prev_end),
      'registrations', (select count(*) from auth.users where (created_at at time zone 'utc')::date >= v_prev_start and (created_at at time zone 'utc')::date <= v_prev_end),
      'credits_consumed', (select coalesce(-sum(delta), 0) from public.credit_ledger where reason = 'consume' and delta < 0 and (created_at at time zone 'utc')::date >= v_prev_start and (created_at at time zone 'utc')::date <= v_prev_end),
      'referral_rewards', (select coalesce(sum(delta), 0) from public.credit_ledger where reason = 'referral_reward' and delta > 0 and (created_at at time zone 'utc')::date >= v_prev_start and (created_at at time zone 'utc')::date <= v_prev_end)
    ),
    'tool_categories', jsonb_build_object(
      'image', (select count(*) from public.usage_records where (recorded_at at time zone 'utc')::date >= v_start and (recorded_at at time zone 'utc')::date <= v_today and tool_type like 'image%'),
      'pdf', (select count(*) from public.usage_records where (recorded_at at time zone 'utc')::date >= v_start and (recorded_at at time zone 'utc')::date <= v_today and tool_type like 'pdf%'),
      'other', (select count(*) from public.usage_records where (recorded_at at time zone 'utc')::date >= v_start and (recorded_at at time zone 'utc')::date <= v_today and tool_type not like 'image%' and tool_type not like 'pdf%')
    ),
    'top_tools', coalesce((
      select jsonb_agg(jsonb_build_object('tool_type', t.tool_type, 'count', t.c) order by t.c desc, t.tool_type)
      from (
        select tool_type, count(*)::int as c
        from public.usage_records
        where (recorded_at at time zone 'utc')::date >= v_start and (recorded_at at time zone 'utc')::date <= v_today
        group by tool_type order by c desc limit 8
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.ff_admin_analytics(int) from public;
grant execute on function public.ff_admin_analytics(int) to service_role;
