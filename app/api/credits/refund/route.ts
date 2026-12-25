import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createCreditStore, CreditError } from "@/lib/credits/store";
import { getActiveRestriction, restrictionBlockedResponse } from "@/lib/admin/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/credits/refund — release a reservation hold after a failed
 *  or cancelled operation. Credits are only ever consumed on settle, so
 *  releasing simply frees the hold (idempotent). */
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
    const out = await createCreditStore(admin).refund(reservationId, user.id);
    return NextResponse.json({ status: out.status });
  } catch (err) {
    if (err instanceof CreditError) {
      const http = err.code === "reservation_not_found" ? 404 : 409;
      return NextResponse.json({ code: err.code, message: err.message }, { status: http });
    }
    console.error("[credits/refund]", err);
    return NextResponse.json({ code: "refund_failed" }, { status: 500 });
  }
}
