/**
 * Plan catalogue + entitlement rules (pure, client-safe, unit-testable).
 *
 * Prices mirror the public pricing page exactly for monthly Pro ($8/month).
 * Yearly Pro is $80/year (two months free) — it is prepared here and in the
 * dashboard checkout, and stays configurable in one place until the
 * guardian confirms the final yearly price before live payments open.
 *
 * Entitlement model:
 *   - Free:      daily operation limit (configurable, default 20/day UTC).
 *   - Pro (mo/y): unlimited operations while the paid period is active.
 * Browser-local file processing is preserved for everyone; the server is
 * the source of truth for plan + usage counts (see PAYMENTS.md).
 */

export type PlanId = "free" | "pro_monthly" | "pro_yearly" | "team_monthly" | "team_yearly";
export type PaidPlanId = Exclude<PlanId, "free">;
export type PaymentMode = "test" | "live";

export interface PlanDef {
  id: PlanId;
  label: string;
  /** Minor units (cents/paise). 0 for Free. */
  amountCents: number;
  currency: string;
  /** Billing period length in days for paid plans; null for Free. */
  periodDays: number | null;
  /** Daily usage limit; null = unlimited. */
  dailyLimit: number | null;
}

export interface PlanOverrides {
  monthlyAmountCents?: number;
  yearlyAmountCents?: number;
  teamMonthlyAmountCents?: number;
  teamYearlyAmountCents?: number;
  currency?: string;
  freeDailyLimit?: number;
}

export const DEFAULT_FREE_DAILY_LIMIT = 20;
/** $8.00 — matches the pricing page's Pro price. */
export const DEFAULT_MONTHLY_AMOUNT_CENTS = 800;
/** $80.00/year = two months free vs monthly billing. Confirm before launch. */
export const DEFAULT_YEARLY_AMOUNT_CENTS = 8000;
/** $24.00/seat/month — matches the pricing page's Team price. */
export const DEFAULT_TEAM_MONTHLY_AMOUNT_CENTS = 2400;
/** $240.00/seat/year — matches Team yearly. */
export const DEFAULT_TEAM_YEARLY_AMOUNT_CENTS = 24000;
export const DEFAULT_CURRENCY = "USD";

function positiveInt(v: number | undefined, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
}

export function resolvePlans(overrides: PlanOverrides = {}): Record<PlanId, PlanDef> {
  const currency = overrides.currency || DEFAULT_CURRENCY;
  return {
    free: {
      id: "free",
      label: "Free",
      amountCents: 0,
      currency,
      periodDays: null,
      dailyLimit: positiveInt(overrides.freeDailyLimit, DEFAULT_FREE_DAILY_LIMIT),
    },
    pro_monthly: {
      id: "pro_monthly",
      label: "Pro Monthly",
      amountCents: positiveInt(overrides.monthlyAmountCents, DEFAULT_MONTHLY_AMOUNT_CENTS),
      currency,
      periodDays: 30,
      dailyLimit: null,
    },
    pro_yearly: {
      id: "pro_yearly",
      label: "Pro Yearly",
      amountCents: positiveInt(overrides.yearlyAmountCents, DEFAULT_YEARLY_AMOUNT_CENTS),
      currency,
      periodDays: 365,
      dailyLimit: null,
    },
    team_monthly: {
      id: "team_monthly",
      label: "Team Monthly",
      amountCents: positiveInt(overrides.teamMonthlyAmountCents, DEFAULT_TEAM_MONTHLY_AMOUNT_CENTS),
      currency,
      periodDays: 30,
      dailyLimit: null,
    },
    team_yearly: {
      id: "team_yearly",
      label: "Team Yearly",
      amountCents: positiveInt(overrides.teamYearlyAmountCents, DEFAULT_TEAM_YEARLY_AMOUNT_CENTS),
      currency,
      periodDays: 365,
      dailyLimit: null,
    },
  };
}

export const PLANS: Record<PlanId, PlanDef> = resolvePlans();

export function isPaidPlan(id: string | null | undefined): id is PaidPlanId {
  return (
    id === "pro_monthly" ||
    id === "pro_yearly" ||
    id === "team_monthly" ||
    id === "team_yearly"
  );
}

/** Minimal entitlement shape needed for plan resolution (DB-row compatible). */
export interface EntitlementLike {
  plan?: string | null;
  status?: string | null;
  current_period_end?: string | null;
  mode?: string | null;
}

/** True when a paid period covers `now`. */
export function isEntitlementActive(
  e: EntitlementLike | null | undefined,
  now: Date = new Date()
): boolean {
  if (!e || !isPaidPlan(e.plan)) return false;
  if (e.status !== "active") return false;
  if (!e.current_period_end) return false;
  const end = new Date(e.current_period_end);
  return !Number.isNaN(end.getTime()) && end.getTime() > now.getTime();
}

/** The plan a user effectively has right now ("free" unless Pro is active). */
export function effectivePlan(
  e: EntitlementLike | null | undefined,
  now: Date = new Date()
): PlanId {
  return isEntitlementActive(e, now) ? (e!.plan as PaidPlanId) : "free";
}

export function periodEndFor(plan: PaidPlanId, from: Date): Date {
  const def = PLANS[plan];
  const end = new Date(from.getTime());
  end.setUTCDate(end.getUTCDate() + (def.periodDays ?? 30));
  return end;
}

/**
 * Period covered by a newly captured payment.
 * Renewal of the same still-active plan extends from the current period
 * end; anything else (first purchase, expired, plan switch) starts now.
 */
export function nextPeriod(
  plan: PaidPlanId,
  existing: EntitlementLike | null | undefined,
  now: Date = new Date()
): { start: Date; end: Date } {
  if (
    existing &&
    existing.plan === plan &&
    isEntitlementActive(existing, now) &&
    existing.current_period_end
  ) {
    const start = new Date(existing.current_period_end);
    return { start, end: periodEndFor(plan, start) };
  }
  return { start: now, end: periodEndFor(plan, now) };
}

/** UTC start-of-day for usage windows (usage resets at UTC midnight). */
export function startOfUtcDay(d: Date = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export interface UsageStatus {
  plan: PlanId;
  dailyLimit: number | null;
  usedToday: number;
  /** null when unlimited. */
  remaining: number | null;
  exhausted: boolean;
}

export function usageStatus(
  plan: PlanId,
  usedToday: number,
  plans: Record<PlanId, PlanDef> = PLANS
): UsageStatus {
  const limit = plans[plan].dailyLimit;
  const used = Math.max(0, Math.floor(usedToday));
  if (limit === null) {
    return { plan, dailyLimit: null, usedToday: used, remaining: null, exhausted: false };
  }
  const remaining = Math.max(0, limit - used);
  return { plan, dailyLimit: limit, usedToday: used, remaining, exhausted: remaining <= 0 };
}
