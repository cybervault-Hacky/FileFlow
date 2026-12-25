import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isLiveVerificationStatus } from "@/lib/community/policy";
import { notifyDeveloperVerification, recordVerificationAudit } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/community/verification/:id/withdraw — the applicant
 *  withdraws an in-progress application. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const { data: row } = await admin
    .from("creator_verification_requests")
    .select("applicant_id, status")
    .eq("id", id)
    .maybeSingle();
  const req = row as { applicant_id: string; status: string } | null;
  if (!req || req.applicant_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });
  if (!isLiveVerificationStatus(req.status)) {
    return NextResponse.json({ code: "not_live", message: "Only an in-progress application can be withdrawn." }, { status: 409 });
  }
  await admin
    .from("creator_verification_requests")
    .update({ status: "withdrawn", updated_at: new Date().toISOString() })
    .eq("id", id);
  await recordVerificationAudit(admin, id, user.id, "withdrawn", {});
  await notifyDeveloperVerification(admin, "Verification application withdrawn", "An applicant withdrew their verification request.");
  return NextResponse.json({ ok: true, status: "withdrawn" });
}
