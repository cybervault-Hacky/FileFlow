import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { findFriendship } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/friends/remove {userId} — remove an accepted friend. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
  const userId = typeof body?.userId === "string" ? body.userId : "";
  if (!userId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const row = await findFriendship(admin, user.id, userId);
  if (!row || row.status !== "accepted") {
    return NextResponse.json({ code: "friendship_not_found" }, { status: 404 });
  }
  await admin.from("friendships").delete().eq("id", row.id);
  return NextResponse.json({ status: "removed" });
}
