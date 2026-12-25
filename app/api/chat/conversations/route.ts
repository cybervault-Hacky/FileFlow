import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicProfiles } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/chat/conversations — accepted friends with last-message
 *  preview, last activity and genuine unread count per peer. */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });

  const { data: friendRows } = await admin
    .from("friendships")
    .select("user_low, user_high")
    .eq("status", "accepted")
    .or(`user_low.eq.${user.id},user_high.eq.${user.id}`);
  type FR = { user_low: string; user_high: string };
  const friendIds = ((friendRows ?? []) as FR[]).map((r) => (r.user_low === user.id ? r.user_high : r.user_low));
  if (!friendIds.length) return NextResponse.json({ conversations: [] });

  const profiles = await publicProfiles(admin, friendIds);
  const { data: convRows } = await admin
    .from("conversations")
    .select("id, user_a, user_b")
    .or(`user_a.eq.${user!.id},user_b.eq.${user!.id}`);
  type CR = { id: string; user_a: string; user_b: string };
  const convByPeer = new Map<string, string>();
  for (const c of (convRows ?? []) as CR[]) {
    convByPeer.set(c.user_a === user.id ? c.user_b : c.user_a, c.id);
  }

  const convIds = [...convByPeer.values()];
  const lastByConv = new Map<string, { body: string | null; created_at: string; attachment_share_id: string | null }>();
  const unreadByConv = new Map<string, number>();
  if (convIds.length) {
    const { data: msgs } = await admin
      .from("messages")
      .select("conversation_id, body, attachment_share_id, created_at, sender_id, read_at")
      .in("conversation_id", convIds)
      .order("created_at", { ascending: false })
      .limit(1000);
    for (const m of (msgs ?? []) as Array<{
      conversation_id: string; body: string | null; attachment_share_id: string | null;
      created_at: string; sender_id: string; read_at: string | null;
    }>) {
      if (!lastByConv.has(m.conversation_id)) {
        lastByConv.set(m.conversation_id, {
          body: m.body,
          created_at: m.created_at,
          attachment_share_id: m.attachment_share_id,
        });
      }
      if (m.sender_id !== user.id && !m.read_at) {
        unreadByConv.set(m.conversation_id, (unreadByConv.get(m.conversation_id) ?? 0) + 1);
      }
    }
  }

  const conversations = friendIds.map((peerId) => {
    const convId = convByPeer.get(peerId) ?? null;
    const last = convId ? lastByConv.get(convId) : undefined;
    return {
      peer: profiles.get(peerId) ?? null,
      conversationId: convId,
      unread: convId ? unreadByConv.get(convId) ?? 0 : 0,
      lastMessage: last
        ? {
            preview: last.body ?? (last.attachment_share_id ? "Shared a file" : ""),
            at: last.created_at,
          }
        : null,
    };
  });
  conversations.sort((a, b) => {
    const ta = a.lastMessage ? Date.parse(a.lastMessage.at) : 0;
    const tb = b.lastMessage ? Date.parse(b.lastMessage.at) : 0;
    return tb - ta;
  });
  return NextResponse.json({ conversations });
}
