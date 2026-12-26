import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { SecurityAuditEvent } from "@/lib/security/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/security/activity — genuine chronological security audit records
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: rows } = await admin
    .from("security_audit_events")
    .select("id, event_type, description, ip_address, user_agent, metadata, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  const events: SecurityAuditEvent[] = (rows ?? []).map((r) => ({
    id: r.id,
    eventType: r.event_type,
    description: r.description,
    ipAddress: r.ip_address,
    userAgent: r.user_agent,
    metadata: r.metadata ?? {},
    createdAt: r.created_at,
  }));

  return NextResponse.json({
    events,
    limitationNote:
      "Security activity reflects authenticated account security operations (password updates, session revocations, deletion requests, unblocks). Raw historical IP/browser access logs prior to this system are constrained by the serverless provider.",
  });
}

/**
 * POST /api/security/activity — log a genuine client-confirmed security action (e.g., password change)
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
    eventType?: string;
    description?: string;
    metadata?: Record<string, unknown>;
  };

  const allowedTypes = new Set([
    "password_change",
    "privacy_toggle",
    "session_revocation",
    "account_data_export",
    "two_factor_review",
  ]);

  const eventType = body.eventType && allowedTypes.has(body.eventType) ? body.eventType : "password_change";
  const description = (body.description ?? "Account security setting updated.").slice(0, 200);

  const { data, error } = await admin
    .from("security_audit_events")
    .insert({
      user_id: user.id,
      event_type: eventType,
      description,
      metadata: body.metadata ?? {},
    })
    .select("id, created_at")
    .single();

  if (error) {
    return NextResponse.json({ code: "log_failed" }, { status: 500 });
  }

  // Also dispatch security notification if it's password_change
  if (eventType === "password_change") {
    await admin.from("notifications").insert({
      user_id: user.id,
      category: "security",
      type: "password_changed",
      title: "Password updated successfully",
      body: "Your account password was updated. If you did not make this change, revoke all active sessions immediately.",
      link: "/app/security",
    });
  }

  return NextResponse.json({ ok: true, id: data.id, createdAt: data.created_at });
}
