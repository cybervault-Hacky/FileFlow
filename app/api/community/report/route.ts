import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST_LIMITS } from "@/lib/community/policy";
import { countSince, getProfile, minutesAgoISO } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REPORTS_MAX_PER_HOUR = 10;

/** POST /api/community/report {reportedUserId, reason, ref?} — feeds
 *  the existing Developer moderation queue (moderation_reports).
 *  The optional ref tags what was reported (e.g. "post:<id>"). */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const reportedUserId = typeof body?.reportedUserId === "string" ? body.reportedUserId : "";
  const reasonRaw = typeof body?.reason === "string" ? body.reason.trim() : "";
  const ref = typeof body?.ref === "string" ? body.ref.trim().slice(0, 80) : "";
  if (!reportedUserId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  if (reportedUserId === user.id) {
    return NextResponse.json({ code: "self_report", message: "You can’t report yourself." }, { status: 400 });
  }
  if (!reasonRaw || reasonRaw.length > POST_LIMITS.reportReasonMax) {
    return NextResponse.json({ code: "invalid_report", message: `Add a short reason (1–${POST_LIMITS.reportReasonMax} characters).` }, { status: 400 });
  }
  const target = await getProfile(admin, reportedUserId);
  if (!target) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const recent = await countSince(admin, "moderation_reports", "reporter_id", user.id, minutesAgoISO(60));
  if (recent >= REPORTS_MAX_PER_HOUR) {
    return NextResponse.json({ code: "rate_limited", message: "You’re reporting too quickly right now. Please wait a little." }, { status: 429 });
  }

  const tagged = `community${ref ? `/${ref}` : ""}: ${reasonRaw}`.slice(0, 500);
  const { error } = await admin.from("moderation_reports").insert({
    reporter_id: user.id,
    reported_id: reportedUserId,
    reason: tagged,
  });
  if (error) return NextResponse.json({ code: "report_failed" }, { status: 500 });
  return NextResponse.json({ ok: true, message: "Thanks — the Developer team will review this report." });
}
