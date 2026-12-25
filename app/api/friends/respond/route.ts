import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { findFriendship, isBlockedBetween } from "@/lib/social/friends";
import { notifyUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/friends/respond {fromUserId, action: accept|decline}. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { fromUserId?: unknown; action?: unknown } | null;
  const fromUserId = typeof body?.fromUserId === "string" ? body.fromUserId : "";
  const action = body?.action === "accept" || body?.action === "decline" ? body.action : null;
  if (!fromUserId || !action) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const row = await findFriendship(admin, user.id, fromUserId);
  if (!row || row.status !== "pending" || row.requester_id !== fromUserId) {
    return NextResponse.json({ code: "request_not_found" }, { status: 404 });
  }

  if (action === "decline") {
    await admin.from("friendships").delete().eq("id", row.id);
    return NextResponse.json({ status: "declined" });
  }

  if (await isBlockedBetween(admin, user.id, fromUserId)) {
    return NextResponse.json({ code: "blocked" }, { status: 403 });
  }
  const { error } = await admin
    .from("friendships")
    .update({ status: "accepted", updated_at: new Date().toISOString() })
    .eq("id", row.id);
  if (error) return NextResponse.json({ code: "respond_failed" }, { status: 500 });

  await notifyUser(admin, {
    userId: fromUserId,
    type: "friend_accepted",
    title: "Friend request accepted",
    body: "You’re now friends on FileFlow. Say hello from Chat.",
    link: "/app/chat",
    actorId: user.id,
  });
  return NextResponse.json({ status: "accepted" });
}
