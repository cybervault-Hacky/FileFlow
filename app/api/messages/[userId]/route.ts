import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertAcceptedFriends, findConversation } from "@/lib/social/chat";
import { publicProfiles } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/messages/[userId] — the 1:1 history with a peer. Participants
 * only: requires an accepted friendship with no block. Attachment share
 * metadata is included so the client can render file cards (the actual
 * bytes are served separately via signed URLs).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId: peerId } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  if (!peerId || peerId === user.id) {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });

  if (!(await assertAcceptedFriends(admin, user.id, peerId))) {
    return NextResponse.json({ code: "not_friends" }, { status: 403 });
  }

  const profiles = await publicProfiles(admin, [peerId]);
  const peer = profiles.get(peerId) ?? null;
  const conversation = await findConversation(admin, user.id, peerId);
  if (!conversation) {
    return NextResponse.json({ conversationId: null, peer, messages: [] });
  }

  const { data: rows, error } = await admin
    .from("messages")
    .select("id, sender_id, body, attachment_share_id, created_at, read_at")
    .eq("conversation_id", conversation.id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) return NextResponse.json({ code: "load_failed" }, { status: 500 });

  type Msg = {
    id: string; sender_id: string; body: string | null;
    attachment_share_id: string | null; created_at: string; read_at: string | null;
  };
  const messages = (rows ?? []) as Msg[];
  const shareIds = [...new Set(messages.map((m) => m.attachment_share_id).filter(Boolean))] as string[];
  const shareById = new Map<string, unknown>();
  if (shareIds.length) {
    const { data: shares } = await admin
      .from("file_shares")
      .select("id, filename, mime_type, size_bytes, status")
      .in("id", shareIds);
    for (const s of shares ?? []) shareById.set((s as { id: string }).id, s);
  }

  return NextResponse.json({
    conversationId: conversation.id,
    peer,
    messages: messages.map((m) => ({
      id: m.id,
      senderId: m.sender_id,
      body: m.body,
      createdAt: m.created_at,
      readAt: m.read_at,
      attachment: m.attachment_share_id ? shareById.get(m.attachment_share_id) ?? null : null,
    })),
  });
}
