import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabasePaymentStore } from "@/lib/payments/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/security/deletion — checks active pending deletion request status
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: request } = await admin
    .from("account_deletion_requests")
    .select("id, status, reason, feedback, requested_at, scheduled_purge_at")
    .eq("user_id", user.id)
    .eq("status", "pending")
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ request: request ?? null });
}

/**
 * POST /api/security/deletion — request or cancel account deletion workflow
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as {
    action?: "request" | "cancel";
    reason?: string;
    feedback?: string;
    confirmText?: string;
  };

  const action = body.action ?? "request";

  if (action === "cancel") {
    // Cancel any active pending deletion request
    const { data: updated, error } = await admin
      .from("account_deletion_requests")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ code: "cancel_failed" }, { status: 500 });
    }

    if (!updated) {
      return NextResponse.json({ code: "no_pending_request", message: "No pending deletion request found" }, { status: 404 });
    }

    // Log security audit event
    await admin.from("security_audit_events").insert({
      user_id: user.id,
      event_type: "account_deletion_cancelled",
      description: "Pending account deletion request was cancelled by account owner.",
      metadata: { requestId: updated.id },
    });

    // Notify user
    await admin.from("notifications").insert({
      user_id: user.id,
      category: "security",
      type: "account_deletion_cancelled",
      title: "Account deletion cancelled",
      body: "Your account deletion request was cancelled. Your account, workflows, and credits remain fully active.",
      link: "/app/security",
    });

    return NextResponse.json({ ok: true, cancelled: true });
  }

  // Handle "request"
  const reason = (body.reason ?? "").trim();
  const feedback = (body.feedback ?? "").trim().slice(0, 500);
  const confirmText = (body.confirmText ?? "").trim();

  if (!reason || reason.length < 3) {
    return NextResponse.json({ code: "missing_reason", message: "Please select or provide a reason for account deletion." }, { status: 400 });
  }

  if (confirmText !== "DELETE") {
    return NextResponse.json({ code: "confirmation_mismatch", message: "Please type DELETE to confirm your deletion request." }, { status: 400 });
  }

  // Check if there is already a pending request
  const { data: existing } = await admin
    .from("account_deletion_requests")
    .select("id, status, scheduled_purge_at")
    .eq("user_id", user.id)
    .eq("status", "pending")
    .maybeSingle();

  if (existing) {
    return NextResponse.json({
      code: "already_pending",
      message: "An account deletion request is already pending.",
      scheduledPurgeAt: existing.scheduled_purge_at,
    }, { status: 409 });
  }

  // Inspect membership/subscription status
  const payStore = createSupabasePaymentStore(admin);
  const entitlement = await payStore.getEntitlement(user.id).catch(() => null);
  const hasActivePaidPlan = entitlement?.status === "active" && entitlement.plan !== "free";

  const scheduledPurgeDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  const { data: newReq, error: insertError } = await admin
    .from("account_deletion_requests")
    .insert({
      user_id: user.id,
      status: "pending",
      reason,
      feedback: feedback || null,
      scheduled_purge_at: scheduledPurgeDate.toISOString(),
    })
    .select("id, status, requested_at, scheduled_purge_at")
    .single();

  if (insertError || !newReq) {
    return NextResponse.json({ code: "request_failed" }, { status: 500 });
  }

  // Log security audit event
  await admin.from("security_audit_events").insert({
    user_id: user.id,
    event_type: "account_deletion_requested",
    description: `Account deletion requested (reason: ${reason}). Scheduled purge in 14 days.`,
    metadata: {
      requestId: newReq.id,
      hasActivePaidPlan,
      scheduledPurgeAt: newReq.scheduled_purge_at,
    },
  });

  // Dispatch high-priority security notification
  await admin.from("notifications").insert({
    user_id: user.id,
    category: "security",
    type: "account_deletion_requested",
    title: "Account deletion request received",
    body: "Your account deletion request has been scheduled for purge in 14 days. You can cancel this request at any time from the Account Security Center.",
    link: "/app/security",
  });

  return NextResponse.json({
    ok: true,
    scheduledPurgeAt: newReq.scheduled_purge_at,
    requestId: newReq.id,
    status: "pending",
    hasActivePaidPlan,
    subscriptionNotice: hasActivePaidPlan
      ? "You have an active paid membership. Please cancel any active recurring subscriptions with your payment provider to avoid future automated billing cycles."
      : null,
  });
}
