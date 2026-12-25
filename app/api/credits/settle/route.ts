import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createCreditStore, CreditError } from "@/lib/credits/store";
import { getActiveRestriction, restrictionBlockedResponse } from "@/lib/admin/server";
import { maybeCompleteReferral } from "@/lib/credits/referral";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/credits/settle — consume a reservation after successful
 * browser-local processing. Idempotent. Also checks referral completion
 * (first successful operation for an invited user).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { reservationId?: unknown } | null;
  const reservationId = typeof body?.reservationId === "string" ? body.reservationId : "";
  if (!reservationId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });

  const restriction = await getActiveRestriction(admin, user.id);
  const blocked = restrictionBlockedResponse(restriction);
  if (blocked) return blocked;

  try {
    const out = await createCreditStore(admin).settle(reservationId, user.id);
    // First successful operation may complete a pending referral reward.
    await maybeCompleteReferral(admin, user.id).catch(() => false);
    const status = await createCreditStore(admin).status(user.id).catch(() => null);
    return NextResponse.json({ status: out.status, cost: out.cost ?? null, credits: status });
  } catch (err) {
    if (err instanceof CreditError) {
      const http = err.code === "reservation_not_found" ? 404 : 409;
      return NextResponse.json({ code: err.code, message: err.message }, { status: http });
    }
    console.error("[credits/settle]", err);
    return NextResponse.json({ code: "settle_failed" }, { status: 500 });
  }
}
