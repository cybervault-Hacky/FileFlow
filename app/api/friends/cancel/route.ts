import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { findFriendship } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/friends/cancel {toUserId} — withdraw my outgoing request. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { toUserId?: unknown } | null;
  const toUserId = typeof body?.toUserId === "string" ? body.toUserId : "";
  if (!toUserId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const row = await findFriendship(admin, user.id, toUserId);
  if (!row || row.status !== "pending" || row.requester_id !== user.id) {
    return NextResponse.json({ code: "request_not_found" }, { status: 404 });
  }
  await admin.from("friendships").delete().eq("id", row.id);
  return NextResponse.json({ status: "cancelled" });
}
