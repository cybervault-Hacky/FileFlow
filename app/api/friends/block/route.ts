import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { pairOf } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/friends/block {userId} — block a user: removes any
 *  friendship/pending request both ways and prevents new requests,
 *  messages and shares (enforced in those APIs). */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
  const userId = typeof body?.userId === "string" ? body.userId : "";
  if (!userId || userId === user.id) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const { data: target } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!target) return NextResponse.json({ code: "user_not_found" }, { status: 404 });

  await admin.from("blocks").upsert(
    { blocker_id: user.id, blocked_id: userId },
    { onConflict: "blocker_id,blocked_id" }
  );
  const [low, high] = pairOf(user.id, userId);
  await admin.from("friendships").delete().eq("user_low", low).eq("user_high", high);

  // Clean up follow relationships both ways when blocking
  await admin
    .from("creator_follows")
    .delete()
    .eq("follower_id", user.id)
    .eq("followee_id", userId);
  await admin
    .from("creator_follows")
    .delete()
    .eq("follower_id", userId)
    .eq("followee_id", user.id);

  return NextResponse.json({ status: "blocked" });
}
