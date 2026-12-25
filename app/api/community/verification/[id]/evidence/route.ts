import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isLiveVerificationStatus, normalizeHttpUrl } from "@/lib/community/policy";
import { analyzeCreatorTrust } from "@/lib/community/trust-analysis";
import {
  gatherTrustSignals, notifyDeveloperVerification, recordVerificationAudit,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/community/verification/:id/evidence — applicant adds
 *  supporting evidence. Responding to a more-information request moves
 *  the application back to under_review, refreshes the advisory
 *  assessment, and notifies the Developer. */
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
    .select("id, applicant_id, status, portfolio_url, website_url, social_links, ownership_statement")
    .eq("id", id)
    .maybeSingle();
  const req = row as {
    applicant_id: string;
    status: string;
    portfolio_url: string | null;
    website_url: string | null;
    social_links: unknown;
    ownership_statement: string | null;
  } | null;
  if (!req || req.applicant_id !== user.id) return NextResponse.json({ code: "not_found" }, { status: 404 });
  if (!isLiveVerificationStatus(req.status)) {
    return NextResponse.json({ code: "not_live", message: "This application can’t accept new evidence." }, { status: 409 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = body?.kind === "statement" ? "statement" : "link";
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 1000) : "";
  let url: string | null = null;
  if (kind === "link") {
    const normalized = normalizeHttpUrl(body?.url ?? null, "Evidence link");
    if (!normalized.ok) {
      return NextResponse.json({ code: "invalid_evidence", message: normalized.error }, { status: 400 });
    }
    url = normalized.url;
    if (!url) return NextResponse.json({ code: "invalid_evidence", message: "Add the link to your evidence." }, { status: 400 });
  } else if (!note) {
    return NextResponse.json({ code: "invalid_evidence", message: "Add a short statement." }, { status: 400 });
  }

  const { error } = await admin.from("creator_verification_evidence").insert({
    request_id: id,
    kind,
    url,
    note: note || null,
    submitted_by: user.id,
  });
  if (error) return NextResponse.json({ code: "evidence_failed" }, { status: 500 });

  if (req.status === "more_info_requested") {
    await admin
      .from("creator_verification_requests")
      .update({ status: "under_review", updated_at: new Date().toISOString() })
      .eq("id", id);
  }
  await recordVerificationAudit(admin, id, user.id, "evidence_added", { kind });

  // Refresh the advisory assessment with the new evidence included.
  const { count } = await admin
    .from("creator_verification_evidence")
    .select("id", { count: "exact", head: true })
    .eq("request_id", id);
  const signals = await gatherTrustSignals(
    admin,
    user.id,
    {
      portfolio_url: req.portfolio_url,
      website_url: req.website_url,
      social_links: req.social_links,
      ownership_statement: req.ownership_statement,
    },
    count ?? 0
  );
  const assessment = analyzeCreatorTrust(signals);
  await admin.from("creator_verification_assessments").insert({
    request_id: id,
    recommendation: assessment.recommendation,
    signals: assessment.signals,
    concerns: assessment.concerns,
    missing_evidence: assessment.missingEvidence,
    history_summary: assessment.historySummary,
    explanation: assessment.explanation,
  });

  await notifyDeveloperVerification(admin, "Verification evidence added", "An applicant added evidence to their verification request.");
  return NextResponse.json({ ok: true, status: req.status === "more_info_requested" ? "under_review" : req.status });
}

