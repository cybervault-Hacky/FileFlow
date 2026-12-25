import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { effectivePlan, type EntitlementLike } from "@/lib/payments/plans";
import { estimateCost, sanitizeWorkload, type WorkloadInput } from "@/lib/credits/pricing";
import { createCreditStore } from "@/lib/credits/store";
import { isDeveloperUser } from "@/lib/membership/resolve";
import { getActiveRestriction, restrictionBlockedResponse, getActiveManualGrantTier } from "@/lib/admin/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/credits/quote — read-only price preview for one operation.
 * Signed-in paid members are unlimited (cost 0); guests are handled by
 * the client locally. Free cost is recomputed server-side from the
 * declared workload (see CREDITS.md for the trust boundary).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { workload?: Partial<WorkloadInput> } | null;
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
      breakdown: [],
      dailyRemaining: null,
      bonusBalance: null,
      insufficient: false,
    });
  }
  const restriction = await getActiveRestriction(admin, user.id);
  const blocked = restrictionBlockedResponse(restriction);
  if (blocked) return blocked;
  const payments = createSupabasePaymentStore(admin);
  const entitlement = (await payments.getEntitlement(user.id).catch(() => null)) as EntitlementLike | null;
  if (await getActiveManualGrantTier(admin, user.id)) {
    return NextResponse.json({
      unlimited: true,
      cost: 0,
      breakdown: [],
      dailyRemaining: null,
      bonusBalance: null,
      insufficient: false,
    });
  }
  if (effectivePlan(entitlement, new Date()) !== "free") {
    return NextResponse.json({
      unlimited: true,
      cost: 0,
      breakdown: [],
      dailyRemaining: null,
      bonusBalance: null,
      insufficient: false,
    });
  }

  const status = await createCreditStore(admin).status(user.id).catch(() => null);
  if (!status) return NextResponse.json({ code: "credits_unavailable" }, { status: 503 });
  const available = status.daily_remaining + status.bonus_balance;
  return NextResponse.json({
    unlimited: false,
    cost: estimate.total,
    breakdown: estimate.breakdown,
    dailyRemaining: status.daily_remaining,
    bonusBalance: status.bonus_balance,
    insufficient: estimate.total > available,
  });
}
