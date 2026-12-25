import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  isLiveVerificationStatus, reapplyEligible, validateVerificationApplication,
} from "@/lib/community/policy";
import { analyzeCreatorTrust, type CreatorTrustAssessment } from "@/lib/community/trust-analysis";
import {
  gatherTrustSignals, notifyDeveloperVerification, recordVerificationAudit,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface VerificationRequestRow {
  id: string;
  applicant_id: string;
  display_name: string;
  category: string | null;
  reason: string;
  portfolio_url: string | null;
  website_url: string | null;
  social_links: unknown;
  ownership_statement: string | null;
  extra_info: string | null;
  status: string;
  decision_reason: string | null;
  requested_info_prompt: string | null;
  reapply_after: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

const REQUEST_COLS =
  "id, applicant_id, display_name, category, reason, portfolio_url, website_url, social_links, ownership_statement, extra_info, status, decision_reason, requested_info_prompt, reapply_after, reviewed_by, reviewed_at, created_at, updated_at";

/** Applicant-safe shape: never includes internal_note or the raw
 *  developer-facing assessment concerns. */
function shapeForApplicant(row: VerificationRequestRow) {
  return {
    id: row.id,
    displayName: row.display_name,
    category: row.category,
    reason: row.reason,
    portfolioUrl: row.portfolio_url,
    websiteUrl: row.website_url,
    socialLinks: Array.isArray(row.social_links) ? row.social_links : [],
    ownershipStatement: row.ownership_statement,
    extraInfo: row.extra_info,
    status: row.status,
    decisionReason: row.decision_reason,
    requestedInfoPrompt: row.requested_info_prompt,
    reapplyAfter: row.reapply_after,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function applicantAssessmentView(a: CreatorTrustAssessment | null, createdAt: string | null) {
  if (!a) return null;
  // Applicants see what evidence is still missing — not internal concerns.
  return { missingEvidence: a.missingEvidence, generatedAt: createdAt };
}

async function latestAssessment(admin: ReturnType<typeof getSupabaseAdminClient>, requestId: string) {
  if (!admin) return null;
  const { data } = await admin
    .from("creator_verification_assessments")
    .select("recommendation, signals, concerns, missing_evidence, history_summary, explanation, created_at")
    .eq("request_id", requestId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const r = data as Record<string, unknown>;
  return {
    assessment: {
      recommendation: String(r.recommendation),
      signals: (r.signals as CreatorTrustAssessment["signals"]) ?? [],
      concerns: (r.concerns as string[]) ?? [],
      missingEvidence: (r.missing_evidence as string[]) ?? [],
      historySummary: (r.history_summary as CreatorTrustAssessment["historySummary"]) ?? {},
      explanation: String(r.explanation ?? ""),
    } as CreatorTrustAssessment,
    createdAt: String(r.created_at ?? ""),
  };
}

/** GET /api/community/verification — my applications + badge state. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const [{ data: rows }, { data: badge }] = await Promise.all([
    admin
      .from("creator_verification_requests")
      .select(REQUEST_COLS)
      .eq("applicant_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    admin
      .from("creator_verification_badges")
      .select("status, approved_at, revoked_at")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  const requests = (rows ?? []) as unknown as VerificationRequestRow[];
  const latest = requests[0] ?? null;
  const latestAssessmentInfo = latest ? await latestAssessment(admin, latest.id) : null;

  const { data: evidenceRows } = latest
    ? await admin
        .from("creator_verification_evidence")
        .select("id, kind, url, note, created_at")
        .eq("request_id", latest.id)
        .order("created_at", { ascending: true })
    : { data: [] };

  return NextResponse.json({
    requests: requests.map(shapeForApplicant),
    latest: latest ? shapeForApplicant(latest) : null,
    evidence: evidenceRows ?? [],
    assessment: latestAssessmentInfo
      ? applicantAssessmentView(latestAssessmentInfo.assessment, latestAssessmentInfo.createdAt)
      : null,
    badge: badge
      ? {
          status: (badge as { status: string }).status,
          approvedAt: (badge as { approved_at: string }).approved_at,
          revokedAt: (badge as { revoked_at: string | null }).revoked_at,
        }
      : null,
    reapplyEligible: reapplyEligible(latest),
  });
}

/** POST /api/community/verification — submit an application. Runs the
 *  deterministic trust analysis immediately (advisory only), records
 *  an audit event, and notifies the Developer. One live application
 *  per user; reapplication after rejection respects the cooldown. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const normalized = validateVerificationApplication({
    displayName: body.displayName,
    category: body.category,
    reason: body.reason,
    portfolioUrl: body.portfolioUrl,
    websiteUrl: body.websiteUrl,
    socialLinks: body.socialLinks,
    ownershipStatement: body.ownershipStatement,
    extraInfo: body.extraInfo,
  });
  if (typeof normalized === "string") {
    return NextResponse.json({ code: "invalid_application", message: normalized }, { status: 400 });
  }

  const { data: latestRows } = await admin
    .from("creator_verification_requests")
    .select("id, status, reapply_after")
    .eq("applicant_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1);
  const latest = (latestRows?.[0] ?? null) as { status: string; reapply_after: string | null } | null;
  if (latest && isLiveVerificationStatus(latest.status)) {
    return NextResponse.json(
      { code: "application_pending", message: "You already have a verification application in progress." },
      { status: 409 }
    );
  }
  if (latest && !reapplyEligible(latest)) {
    const when = latest.reapply_after
      ? new Date(latest.reapply_after).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" })
      : "soon";
    return NextResponse.json(
      { code: "reapply_cooldown", message: `You can apply again after ${when}.` },
      { status: 400 }
    );
  }

  const { data: inserted, error } = await admin
    .from("creator_verification_requests")
    .insert({
      applicant_id: user.id,
      display_name: normalized.displayName,
      category: normalized.category,
      reason: normalized.reason,
      portfolio_url: normalized.portfolioUrl,
      website_url: normalized.websiteUrl,
      social_links: normalized.socialLinks,
      ownership_statement: normalized.ownershipStatement,
      extra_info: normalized.extraInfo,
      status: "pending",
    })
    .select(REQUEST_COLS)
    .single();
  if (error || !inserted) {
    if ((error as { code?: string } | null)?.code === "23505") {
      return NextResponse.json(
        { code: "application_pending", message: "You already have a verification application in progress." },
        { status: 409 }
      );
    }
    return NextResponse.json({ code: "application_failed" }, { status: 500 });
  }
  const reqRow = inserted as unknown as VerificationRequestRow;

  // Evidence rows from structured fields (applicant-only visibility).
  const evidenceRows: Array<Record<string, unknown>> = [];
  if (normalized.portfolioUrl) evidenceRows.push({ kind: "link", url: normalized.portfolioUrl, note: "Portfolio" });
  if (normalized.websiteUrl) evidenceRows.push({ kind: "link", url: normalized.websiteUrl, note: "Official website" });
  for (const link of normalized.socialLinks) evidenceRows.push({ kind: "link", url: link, note: "Public profile" });
  if (normalized.ownershipStatement) {
    evidenceRows.push({ kind: "statement", url: null, note: normalized.ownershipStatement });
  }
  if (evidenceRows.length) {
    await admin.from("creator_verification_evidence").insert(
      evidenceRows.map((e) => ({ request_id: reqRow.id, submitted_by: user.id, ...e }))
    );
  }

  const signals = await gatherTrustSignals(
    admin,
    user.id,
    {
      portfolio_url: normalized.portfolioUrl,
      website_url: normalized.websiteUrl,
      social_links: normalized.socialLinks,
      ownership_statement: normalized.ownershipStatement,
    },
    evidenceRows.length
  );
  const assessment = analyzeCreatorTrust(signals);
  await admin.from("creator_verification_assessments").insert({
    request_id: reqRow.id,
    recommendation: assessment.recommendation,
    signals: assessment.signals,
    concerns: assessment.concerns,
    missing_evidence: assessment.missingEvidence,
    history_summary: assessment.historySummary,
    explanation: assessment.explanation,
  });
  await recordVerificationAudit(admin, reqRow.id, user.id, "submitted", {
    recommendation: assessment.recommendation,
  });
  await notifyDeveloperVerification(
    admin,
    "New Verified Creator application",
    `${normalized.displayName} submitted a verification request.`
  );

  return NextResponse.json(
    {
      request: shapeForApplicant(reqRow),
      assessment: applicantAssessmentView(assessment, new Date().toISOString()),
    },
    { status: 201 }
  );
}
