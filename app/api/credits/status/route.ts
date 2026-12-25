import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createCreditStore } from "@/lib/credits/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/credits/status — daily allocation, bonus balance, reset time
 *  and the latest ledger transactions for the signed-in user. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "credits_not_configured" }, { status: 503 });

  try {
    const s = await createCreditStore(admin).status(userData.user.id);
    return NextResponse.json({
      dailyGranted: s.daily_granted,
      dailyConsumedToday: s.daily_consumed_today,
      dailyRemaining: s.daily_remaining,
      bonusBalance: s.bonus_balance,
      nextResetAt: s.next_reset_at,
      recentTransactions: s.recent_transactions,
    });
  } catch (err) {
    console.error("[credits/status]", err);
    return NextResponse.json({ code: "status_failed" }, { status: 500 });
  }
}
