import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notifications";
import { getProfile } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/community/follows/respond {followId, action} — the owner
 *  of a private profile accepts or rejects a pending follow request.
 *  Only the followee can respond; only pending rows can be answered. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { followId?: unknown; action?: unknown } | null;
  const followId = typeof body?.followId === "string" ? body.followId : "";
  const action = body?.action === "accept" ? "accept" : body?.action === "reject" ? "reject" : null;
  if (!followId || !action) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const { data: row } = await admin
    .from("creator_follows")
    .select("id, follower_id, followee_id, status")
    .eq("id", followId)
    .maybeSingle();
  const f = row as { follower_id: string; followee_id: string; status: string } | null;
  if (!f || f.followee_id !== user.id || f.status !== "pending") {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }

  if (action === "reject") {
    await admin.from("creator_follows").delete().eq("id", followId);
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  const { error } = await admin
    .from("creator_follows")
    .update({ status: "accepted", updated_at: new Date().toISOString() })
    .eq("id", followId);
  if (error) return NextResponse.json({ code: "respond_failed" }, { status: 500 });

  const myProfile = await getProfile(admin, user.id);
  const myName = myProfile?.display_name?.trim() || myProfile?.username || "A creator";
  await notifyUser(admin, {
    userId: f.follower_id,
    type: "follow_request_accepted",
    title: "Follow request accepted",
    body: `${myName} accepted your follow request.`,
    link: `/app/community/profile/${myProfile?.username ?? ""}`,
    actorId: user.id,
  });
  return NextResponse.json({ ok: true, status: "accepted" });
}
