import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDeveloperUser } from "@/lib/membership/resolve";
import {
  getProfile, recordVerificationAudit, shapeCreator, verifiedCreatorIds,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/developer/verification/:id — full application dossier for
 *  the Developer: application, evidence, latest advisory assessment,
 *  applicant public profile, and badge state. Opening a pending
 *  application moves it to under_review (audited). Developer-only,
 *  verified server-side on every call. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "verification_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "verification_not_configured" }, { status: 503 });
  if (!(await isDeveloperUser(admin, user.id, user.email))) {
    return NextResponse.json({ code: "forbidden" }, { status: 403 });
  }

  const { data: row } = await admin
    .from("creator_verification_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  const req = row as Record<string, unknown> | null;
  if (!req) return NextResponse.json({ code: "not_found" }, { status: 404 });

  if (req.status === "pending") {
    await admin
      .from("creator_verification_requests")
      .update({ status: "under_review", updated_at: new Date().toISOString() })
      .eq("id", id);
    req.status = "under_review";
    await recordVerificationAudit(admin, id, user.id, "under_review", {});
  }

  const applicantId = String(req.applicant_id);
  const [{ data: evidence }, { data: assessments }, profile, { data: badgeData }] = await Promise.all([
    admin
      .from("creator_verification_evidence")
      .select("id, kind, url, note, submitted_by, created_at")
      .eq("request_id", id)
      .order("created_at", { ascending: true }),
    admin
      .from("creator_verification_assessments")
      .select("recommendation, signals, concerns, missing_evidence, history_summary, explanation, created_at")
      .eq("request_id", id)
      .order("created_at", { ascending: false })
      .limit(5),
    getProfile(admin, applicantId),
    admin
      .from("creator_verification_badges")
      .select("status, approved_at, approved_by, revoked_at, revoked_by, revoke_reason, request_id")
      .eq("user_id", applicantId)
      .maybeSingle(),
  ]);

  const verified = await verifiedCreatorIds(admin, [applicantId]);
  const badge = (badgeData ?? null) as unknown as Record<string, unknown> | null;

  return NextResponse.json({
    request: {
      id: String(req.id),
      displayName: String(req.display_name),
      category: (req.category as string | null) ?? null,
      reason: String(req.reason),
      portfolioUrl: (req.portfolio_url as string | null) ?? null,
      websiteUrl: (req.website_url as string | null) ?? null,
      socialLinks: Array.isArray(req.social_links) ? req.social_links : [],
      ownershipStatement: (req.ownership_statement as string | null) ?? null,
      extraInfo: (req.extra_info as string | null) ?? null,
      status: String(req.status),
      decisionReason: (req.decision_reason as string | null) ?? null,
      requestedInfoPrompt: (req.requested_info_prompt as string | null) ?? null,
      internalNote: (req.internal_note as string | null) ?? null,
      reapplyAfter: (req.reapply_after as string | null) ?? null,
      reviewedBy: (req.reviewed_by as string | null) ?? null,
      reviewedAt: (req.reviewed_at as string | null) ?? null,
      createdAt: String(req.created_at),
      updatedAt: String(req.updated_at),
    },
    evidence: evidence ?? [],
    assessments: assessments ?? [],
    applicant: profile ? shapeCreator(profile, verified.has(applicantId)) : null,
    badge: badge
      ? {
          status: String(badge.status),
          approvedAt: badge.approved_at,
          approvedBy: badge.approved_by,
          revokedAt: badge.revoked_at,
          revokedBy: badge.revoked_by,
          revokeReason: badge.revoke_reason,
          requestId: badge.request_id,
        }
      : null,
  });
}
