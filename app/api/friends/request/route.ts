import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { findFriendship, isBlockedBetween, pairOf } from "@/lib/social/friends";
import { notifyUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/friends/request {toUserId} — send a friend request. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { toUserId?: unknown } | null;
  const toUserId = typeof body?.toUserId === "string" ? body.toUserId : "";
  if (!toUserId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  if (toUserId === user.id) return NextResponse.json({ code: "cannot_add_self" }, { status: 400 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const { data: target } = await admin.from("profiles").select("id, display_name").eq("id", toUserId).maybeSingle();
  if (!target) return NextResponse.json({ code: "user_not_found" }, { status: 404 });
  if (await isBlockedBetween(admin, user.id, toUserId)) {
    return NextResponse.json({ code: "blocked" }, { status: 403 });
  }
  const existing = await findFriendship(admin, user.id, toUserId);
  if (existing) {
    return NextResponse.json({ code: "request_exists", status: existing.status }, { status: 409 });
  }

  const [low, high] = pairOf(user.id, toUserId);
  const { error } = await admin.from("friendships").insert({
    user_low: low,
    user_high: high,
    requester_id: user.id,
    status: "pending",
  });
  if (error) return NextResponse.json({ code: "request_failed" }, { status: 500 });

  await notifyUser(admin, {
    userId: toUserId,
    type: "friend_request",
    title: "New friend request",
    body: "Someone wants to connect with you on FileFlow.",
    link: "/app/friends",
    actorId: user.id,
  });
  return NextResponse.json({ status: "pending" });
}
