import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicProfiles } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/friends — my friends, incoming/outgoing requests and blocks,
 *  each shaped as a public profile (avatar, name, username, real
 *  presence, server-resolved membership tier). */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const { data: rows } = await admin
    .from("friendships")
    .select("user_low, user_high, requester_id, status")
    .or(`user_low.eq.${user.id},user_high.eq.${user.id}`);
  const { data: blockRows } = await admin
    .from("blocks")
    .select("blocked_id")
    .eq("blocker_id", user.id);

  type Row = { user_low: string; user_high: string; requester_id: string; status: string };
  const friendships = (rows ?? []) as Row[];
  const other = (r: Row) => (r.user_low === user.id ? r.user_high : r.user_low);

  const friendIds = friendships.filter((r) => r.status === "accepted").map(other);
  const incomingIds = friendships
    .filter((r) => r.status === "pending" && r.requester_id !== user.id)
    .map(other);
  const outgoingIds = friendships
    .filter((r) => r.status === "pending" && r.requester_id === user.id)
    .map(other);
  const blockedIds = ((blockRows ?? []) as Array<{ blocked_id: string }>).map((r) => r.blocked_id);

  const profiles = await publicProfiles(admin, [...friendIds, ...incomingIds, ...outgoingIds, ...blockedIds]);
  const pick = (ids: string[]) => ids.map((id) => profiles.get(id)).filter(Boolean);
  return NextResponse.json({
    friends: pick(friendIds),
    incoming: pick(incomingIds),
    outgoing: pick(outgoingIds),
    blocked: pick(blockedIds),
  });
}
