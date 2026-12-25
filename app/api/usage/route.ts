import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPlans, getPaymentConfig } from "@/lib/payments/config";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import {
  effectivePlan,
  startOfUtcDay,
  usageStatus,
  type EntitlementLike,
} from "@/lib/payments/plans";
import { identityTierForEntitlement } from "@/lib/membership/tiers";
import { isDeveloperUser, resolveIdentityTier } from "@/lib/membership/resolve";
import { getActiveRestriction, restrictionBlockedResponse } from "@/lib/admin/server";
import { createCreditStore } from "@/lib/credits/store";

/**
 * Usage API — the server is the source of truth for plan + counts.
 *  GET  → current plan, today's usage, remaining quota, reset time.
 *  POST → record one completed operation; rejected (429) once the plan's
 *         daily limit is reached. Writes go through the service-role
 *         store after limit checks, so clients cannot forge counts.
 * Browser-local processing itself is preserved: tools may run offline,
 * and the client fails open if this API is unreachable (signing the
 * limit remains enforced in the UI + dashboard — see PAYMENTS.md).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveStatus(userId: string, email?: string | null) {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  const store = createSupabasePaymentStore(admin);
  const plans = getPlans();
  const entitlement = (await store.getEntitlement(userId)) as EntitlementLike | null;
  const plan = effectivePlan(entitlement, new Date());
  // Developer override: special trusted account, resolved server-side
  // from the verified email / developer_accounts table. No payment or
  // subscription record is created or implied.
  const isDeveloper = await isDeveloperUser(admin, userId, email);
  // Control Center moderation + manual grants, resolved server-side:
  // paid tier first, then an active manual grant (never vice versa).
  const restriction = isDeveloper ? null : await getActiveRestriction(admin, userId).catch(() => null);
  const resolvedTier = isDeveloper
    ? "developer"
    : await resolveIdentityTier(admin, userId, email).catch(() => identityTierForEntitlement(entitlement));
  const used = await store.countUsageSince(userId, startOfUtcDay().toISOString());
  const status = usageStatus(plan, used, plans);
  // Credit balances (Free only; Pro/Team are unlimited and never charged).
  // Additive: legacy operation-count fields above stay for compatibility.
  let credits: unknown = undefined;
  if (plan === "free" && !isDeveloper) {
    try {
      const cs = await createCreditStore(admin).status(userId);
      credits = {
        dailyGranted: cs.daily_granted,
        dailyRemaining: cs.daily_remaining,
        bonusBalance: cs.bonus_balance,
        nextResetAt: cs.next_reset_at,
      };
    } catch { credits = undefined; }
  }
  const resetAt = new Date(startOfUtcDay().getTime() + 24 * 60 * 60 * 1000);
  return {
    restriction,
    store,
    body: {
      ...status,
      periodEnd: entitlement?.current_period_end ?? null,
      subscriptionMode: entitlement?.mode ?? null,
      entitlementStatus: entitlement?.status ?? null,
      identityTier: isDeveloper ? "developer" : resolvedTier,
      restriction: restriction
        ? { kind: restriction.kind, reason: restriction.reason, expiresAt: restriction.expiresAt }
        : null,
      ...((isDeveloper || resolvedTier === "pro" || resolvedTier === "team")
        ? { dailyLimit: null, remaining: null, exhausted: false }
        : {}),
      paymentsMode: getPaymentConfig().mode,
      ...(credits ? { credits } : {}),
      resetAt: resetAt.toISOString(),
    },
  };
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ code: "usage_not_configured", plan: "free", dailyLimit: null, usedToday: 0, remaining: null, exhausted: false }, { status: 503 });
  }
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    return NextResponse.json({ code: "unauthorized", message: "Please sign in." }, { status: 401 });
  }
  const resolved = await resolveStatus(userData.user.id, userData.user.email).catch(() => null);
  if (!resolved) {
    return NextResponse.json({ code: "usage_not_configured", plan: "free", dailyLimit: null, usedToday: 0, remaining: null, exhausted: false }, { status: 503 });
  }
  return NextResponse.json(resolved.body);
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ code: "usage_not_configured" }, { status: 503 });
  }
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return NextResponse.json({ code: "unauthorized", message: "Please sign in." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { toolType?: unknown } | null;
  const toolType = typeof body?.toolType === "string" ? body.toolType.trim() : "";
  if (!toolType || toolType.length > 64) {
    return NextResponse.json({ code: "invalid_request", message: "Missing tool type." }, { status: 400 });
  }

  const resolved = await resolveStatus(user.id, user.email).catch(() => null);
  if (!resolved) {
    return NextResponse.json({ code: "usage_not_configured" }, { status: 503 });
  }
  const blocked = restrictionBlockedResponse(resolved.restriction);
  if (blocked) return blocked;
  if (resolved.body.exhausted) {
    return NextResponse.json(
      { code: "usage_limit_reached", message: "Daily limit reached for your plan.", ...resolved.body },
      { status: 429 }
    );
  }

  try {
    await resolved.store.insertUsage(user.id, toolType);
  } catch (err) {
    console.error("[usage] record failed:", err);
    return NextResponse.json({ code: "record_failed" }, { status: 502 });
  }

  const updated = await resolveStatus(user.id).catch(() => null);
  return NextResponse.json(updated?.body ?? resolved.body);
}
