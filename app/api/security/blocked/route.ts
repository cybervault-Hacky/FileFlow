import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { BlockedUserItem } from "@/lib/security/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/security/blocked — lists users blocked by the authenticated user
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: blockRows } = await admin
    .from("blocks")
    .select("blocked_id")
    .eq("blocker_id", user.id);

  const blockedIds = (blockRows ?? []).map((b: { blocked_id: string }) => b.blocked_id);
  if (blockedIds.length === 0) {
    return NextResponse.json({ blockedUsers: [] });
  }

  const { data: profiles } = await admin
    .from("profiles")
    .select("id, display_name, username, avatar_id, avatar_url")
    .in("id", blockedIds);

  const blockedUsers: BlockedUserItem[] = (profiles ?? []).map((p: any) => ({
    userId: p.id,
    displayName: p.display_name || "FileFlow User",
    username: p.username ?? null,
    avatarId: p.avatar_id ?? null,
    avatarUrl: p.avatar_url ?? null,
  }));

  return NextResponse.json({ blockedUsers });
}

/**
 * POST /api/security/blocked — unblocks a user with confirmation and security audit logging
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { userId?: string };
  const targetId = typeof body.userId === "string" ? body.userId.trim() : "";
  if (!targetId) {
    return NextResponse.json({ code: "missing_user_id" }, { status: 400 });
  }

  // Delete from blocks table
  const { error } = await admin
    .from("blocks")
    .delete()
    .eq("blocker_id", user.id)
    .eq("blocked_id", targetId);

  if (error) {
    return NextResponse.json({ code: "unblock_failed" }, { status: 500 });
  }

  // Log audit record
  await admin.from("security_audit_events").insert({
    user_id: user.id,
    event_type: "user_unblocked",
    description: `User ${targetId.slice(0, 8)}… unblocked from privacy controls.`,
    metadata: { unblockedUserId: targetId },
  });

  return NextResponse.json({ ok: true, unblocked: true });
}
