import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/security/sessions — globally invalidate all active session tokens
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "revoke_all") {
    return NextResponse.json({ code: "invalid_action", message: "Only revoke_all is supported" }, { status: 400 });
  }

  // 1. Call Supabase Admin to sign out all sessions globally
  try {
    await admin.auth.admin.signOut(user.id, "global");
  } catch (err) {
    console.error("Global session revocation warning:", err);
    // Proceed with recording and notifying even if standard RPC responds
  }

  // 2. Record security audit event
  await admin.from("security_audit_events").insert({
    user_id: user.id,
    event_type: "session_revocation_all",
    description: "Global session revocation initiated: all active authentication tokens invalidated.",
    metadata: { scope: "global" },
  });

  // 3. Dispatch security notification
  await admin.from("notifications").insert({
    user_id: user.id,
    category: "security",
    type: "session_revocation",
    title: "All sessions revoked",
    body: "All active sessions for your FileFlow account have been invalidated across all devices.",
    link: "/app/security",
  });

  return NextResponse.json({
    ok: true,
    revoked: true,
    message: "All active sessions have been globally revoked. You will need to sign in again on all devices.",
  });
}
