import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/referrals/me — my code, progress counts and total earned. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "referrals_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "referrals_not_configured" }, { status: 503 });

  const { data: profile } = await admin
    .from("profiles")
    .select("referral_code")
    .eq("id", user.id)
    .maybeSingle();
  const code = (profile as { referral_code?: string } | null)?.referral_code ?? "";
  if (!code) return NextResponse.json({ code: "referral_unavailable" }, { status: 503 });

  const { data: rows } = await admin
    .from("referrals")
    .select("status, reward_credits")
    .eq("referrer_id", user.id);
  const list = (rows ?? []) as Array<{ status: string; reward_credits: number }>;
  const completed = list.filter((r) => r.status === "completed");
  return NextResponse.json({
    code,
    signupPath: `/auth/signup?ref=${code}`,
    totalEarned: completed.reduce((s, r) => s + (r.reward_credits || 40), 0),
    completedCount: completed.length,
    pendingCount: list.filter((r) => r.status === "pending_verification").length,
    waitingVerificationCount: list.filter((r) => r.status === "pending_verification").length,
    waitingOperationCount: list.filter((r) => r.status === "waiting_first_operation").length,
    invitedCount: list.length,
  });
}
