import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDeveloperUser } from "@/lib/membership/resolve";
import { notifyUser } from "@/lib/notifications";
import {
  isLiveVerificationStatus, reapplyAfterFor,
} from "@/lib/community/policy";
import { recordVerificationAudit } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DecisionAction = "approve" | "reject" | "request-info" | "revoke";

/**
 * POST /api/developer/verification/:id/decision {action, reason?,
 * requestedInfo?, internalNote?} — the Developer's final decision.
 * Developer-verified server-side; every action is audited and the
 * applicant is notified. The badge is created ONLY here (transactional
 * upsert) — never by frontend state or by the advisory assessment.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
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

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action as DecisionAction | undefined;
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
  const requestedInfo = typeof body?.requestedInfo === "string" ? body.requestedInfo.trim().slice(0, 1000) : "";
  const internalNote = typeof body?.internalNote === "string" ? body.internalNote.trim().slice(0, 2000) : "";
  if (!action || !["approve", "reject", "request-info", "revoke"].includes(action)) {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }
  if ((action === "reject" || action === "revoke") && !reason) {
    return NextResponse.json(
      { code: "reason_required", message: action === "reject" ? "A reason is required to reject an application." : "A reason is required to revoke a badge." },
      { status: 400 }
    );
  }
  if (action === "request-info" && !requestedInfo) {
    return NextResponse.json({ code: "info_required", message: "Describe the information you’re requesting." }, { status: 400 });
  }

  const { data: row } = await admin
    .from("creator_verification_requests")
    .select("id, applicant_id, status, display_name")
    .eq("id", id)
    .maybeSingle();
  const req = row as { applicant_id: string; status: string; display_name: string } | null;
  if (!req) return NextResponse.json({ code: "not_found" }, { status: 404 });
  const now = new Date().toISOString();

  if (action === "revoke") {
    const { data: badgeRow } = await admin
      .from("creator_verification_badges")
      .select("user_id, request_id, status")
      .eq("user_id", req.applicant_id)
      .maybeSingle();
    const badge = badgeRow as { request_id: string; status: string } | null;
    if (!badge || badge.status !== "active") {
      return NextResponse.json({ code: "no_active_badge", message: "This creator has no active badge to revoke." }, { status: 409 });
    }
    const { error } = await admin
      .from("creator_verification_badges")
      .update({ status: "revoked", revoked_by: user.id, revoked_at: now, revoke_reason: reason, updated_at: now })
      .eq("user_id", req.applicant_id);
    if (error) return NextResponse.json({ code: "revoke_failed" }, { status: 500 });
    await admin
      .from("creator_verification_requests")
      .update({ status: "revoked", reviewed_by: user.id, reviewed_at: now, decision_reason: reason, updated_at: now })
      .eq("id", badge.request_id);
    await recordVerificationAudit(admin, badge.request_id, user.id, "badge_revoked", { reason, viaRequest: id });
    await notifyUser(admin, {
      userId: req.applicant_id,
      type: "verification_revoked",
      title: "Verified Creator badge revoked",
      body: `Your FileFlow Verified Creator badge was revoked. Reason: ${reason}`,
      link: "/app/community/verification",
      actorId: user.id,
    });
    return NextResponse.json({ ok: true, status: "revoked" });
  }

  // approve / reject / request-info require a live application.
  if (!isLiveVerificationStatus(req.status)) {
    return NextResponse.json({ code: "not_live", message: "This application is no longer in progress." }, { status: 409 });
  }

  const basePatch: Record<string, unknown> = {
    reviewed_by: user.id,
    reviewed_at: now,
    updated_at: now,
  };
  if (internalNote) basePatch.internal_note = internalNote;

  if (action === "approve") {
    const { error } = await admin
      .from("creator_verification_requests")
      .update({ ...basePatch, status: "approved", decision_reason: reason || null })
      .eq("id", id);
    if (error) return NextResponse.json({ code: "decision_failed" }, { status: 500 });
    const { error: badgeError } = await admin
      .from("creator_verification_badges")
      .upsert(
        {
          user_id: req.applicant_id,
          request_id: id,
          status: "active",
          approved_by: user.id,
          approved_at: now,
          revoked_by: null,
          revoked_at: null,
          revoke_reason: null,
          updated_at: now,
        },
        { onConflict: "user_id" }
      );
    if (badgeError) return NextResponse.json({ code: "badge_failed" }, { status: 500 });
    await recordVerificationAudit(admin, id, user.id, "approved", { badge: true });
    await notifyUser(admin, {
      userId: req.applicant_id,
      type: "verification_approved",
      title: "You’re a Verified Creator",
      body: "Your identity and creator trust were reviewed and approved. Your badge is now live.",
      link: "/app/community/verification",
      actorId: user.id,
    });
    return NextResponse.json({ ok: true, status: "approved" });
  }

  if (action === "reject") {
    const { error } = await admin
      .from("creator_verification_requests")
      .update({
        ...basePatch,
        status: "rejected",
        decision_reason: reason,
        reapply_after: reapplyAfterFor(),
      })
      .eq("id", id);
    if (error) return NextResponse.json({ code: "decision_failed" }, { status: 500 });
    await recordVerificationAudit(admin, id, user.id, "rejected", { reason });
    await notifyUser(admin, {
      userId: req.applicant_id,
      type: "verification_rejected",
      title: "Verification decision",
      body: `Your verification application wasn’t approved this time. Reason: ${reason}`,
      link: "/app/community/verification",
      actorId: user.id,
    });
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  // request-info
  const { error } = await admin
    .from("creator_verification_requests")
    .update({
      ...basePatch,
      status: "more_info_requested",
      requested_info_prompt: requestedInfo,
    })
    .eq("id", id);
  if (error) return NextResponse.json({ code: "decision_failed" }, { status: 500 });
  await recordVerificationAudit(admin, id, user.id, "more_info_requested", { requestedInfo });
  await notifyUser(admin, {
    userId: req.applicant_id,
    type: "verification_more_info",
    title: "More information requested",
    body: `The reviewer needs a bit more: ${requestedInfo}`,
    link: "/app/community/verification",
    actorId: user.id,
  });
  return NextResponse.json({ ok: true, status: "more_info_requested" });
}
