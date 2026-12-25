import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { effectivePlan, type EntitlementLike } from "@/lib/payments/plans";
import { estimateCost, sanitizeWorkload, type WorkloadInput } from "@/lib/credits/pricing";
import { createCreditStore, CreditError } from "@/lib/credits/store";
import { isDeveloperUser } from "@/lib/membership/resolve";
import { getActiveRestriction, restrictionBlockedResponse, getActiveManualGrantTier } from "@/lib/admin/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/credits/reserve — atomically hold the estimated cost
 * (daily bucket first, then bonus) for one operation. Idempotent by
 * idempotencyKey. Paid members skip reservations entirely (unlimited).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    workload?: Partial<WorkloadInput>;
    idempotencyKey?: unknown;
  } | null;
  const key = typeof body?.idempotencyKey === "string" && body.idempotencyKey.length <= 100
    ? body.idempotencyKey
    : null;
  const workload = sanitizeWorkload(body?.workload ?? {});
  const estimate = estimateCost(workload);

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });

  // Developer override: unlimited, no reservation, no deduction,
  // and no ledger rows are ever written for this account here.
  if (await isDeveloperUser(admin, user.id, user.email)) {
    return NextResponse.json({
      unlimited: true,
      cost: 0,
      reservationId: null,
    });
  }
  const restriction = await getActiveRestriction(admin, user.id);
  const blocked = restrictionBlockedResponse(restriction);
  if (blocked) return blocked;
  const payments = createSupabasePaymentStore(admin);
  const entitlement = (await payments.getEntitlement(user.id).catch(() => null)) as EntitlementLike | null;
  if (effectivePlan(entitlement, new Date()) !== "free") {
    return NextResponse.json({ unlimited: true, cost: 0, reservationId: null });
  }
  if (await getActiveManualGrantTier(admin, user.id)) {
    return NextResponse.json({ unlimited: true, cost: 0, reservationId: null });
  }

  try {
    const reserved = await createCreditStore(admin).reserve({
      userId: user.id,
      toolType: workload.toolType,
      cost: estimate.total,
      breakdown: estimate.breakdown,
      idempotencyKey: key,
    });
    return NextResponse.json({
      reservationId: reserved.reservation_id,
      cost: reserved.cost,
      dailyHold: reserved.daily_hold,
      bonusHold: reserved.bonus_hold,
      dailyRemaining: reserved.daily_remaining ?? null,
      bonusBalance: reserved.bonus_balance ?? null,
      breakdown: estimate.breakdown,
      idempotent: reserved.idempotent ?? false,
    });
  } catch (err) {
    if (err instanceof CreditError && err.code === "insufficient_credits") {
      const status = await createCreditStore(admin).status(user.id).catch(() => null);
      return NextResponse.json(
        {
          code: "insufficient_credits",
          message: "Not enough credits for this operation.",
          cost: estimate.total,
          dailyRemaining: status?.daily_remaining ?? null,
          bonusBalance: status?.bonus_balance ?? null,
        },
        { status: 402 }
      );
    }
    console.error("[credits/reserve]", err);
    return NextResponse.json({ code: "reserve_failed" }, { status: 500 });
  }
}
