import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/social/counts — genuine counts only: pending incoming friend
 *  requests, unread messages addressed to me, unread notifications. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const [{ count: pending }, { count: notif }] = await Promise.all([
    admin
      .from("friendships")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending")
      .neq("requester_id", user.id)
      .or(`user_low.eq.${user.id},user_high.eq.${user.id}`),
    admin
      .from("notifications")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
  ]);

  const { data: convs } = await admin
    .from("conversations")
    .select("id")
    .or(`user_a.eq.${user.id},user_b.eq.${user.id}`);
  const convIds = ((convs ?? []) as Array<{ id: string }>).map((c) => c.id);
  let unreadMessages = 0;
  if (convIds.length) {
    const { count } = await admin
      .from("messages")
      .select("*", { count: "exact", head: true })
      .in("conversation_id", convIds)
      .neq("sender_id", user.id)
      .is("read_at", null);
    unreadMessages = count ?? 0;
  }

  return NextResponse.json({
    pendingRequests: pending ?? 0,
    unreadMessages,
    unreadNotifications: notif ?? 0,
  });
}
