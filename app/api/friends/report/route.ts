import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/friends/report {userId, reason?} — records a moderation
 *  report for operator review (no automated action is taken). */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { userId?: unknown; reason?: unknown } | null;
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const reason = typeof body?.reason === "string" ? body.reason.slice(0, 500) : null;
  if (!userId || userId === user.id) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { error } = await admin.from("moderation_reports").insert({
    reporter_id: user.id,
    reported_id: userId,
    reason,
  });
  if (error) return NextResponse.json({ code: "report_failed" }, { status: 500 });
  return NextResponse.json({ status: "reported" });
}
