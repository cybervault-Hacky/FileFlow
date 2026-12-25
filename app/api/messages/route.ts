import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertAcceptedFriends, getOrCreateConversation } from "@/lib/social/chat";
import { notifyUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/messages {recipientId, body?, shareId?} — send a 1:1 message
 * (optionally carrying a shared file) to an accepted friend. The row is
 * inserted with the service role after friendship + block checks; the
 * recipient is notified with a genuine unread notification.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    recipientId?: unknown;
    body?: unknown;
    shareId?: unknown;
  } | null;
  const recipientId = typeof body?.recipientId === "string" ? body.recipientId : "";
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  const shareId = typeof body?.shareId === "string" && body.shareId ? body.shareId : null;
  if (!recipientId || (!text && !shareId)) {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }
  if (text.length > 4000) return NextResponse.json({ code: "message_too_long" }, { status: 400 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });

  if (!(await assertAcceptedFriends(admin, user.id, recipientId))) {
    return NextResponse.json({ code: "not_friends" }, { status: 403 });
  }

  if (shareId) {
    const { data: share } = await admin
      .from("file_shares")
      .select("id, sender_id, recipient_id, status, expires_at")
      .eq("id", shareId)
      .maybeSingle();
    const s = share as { sender_id: string; recipient_id: string; status: string; expires_at: string | null } | null;
    const expired = s?.expires_at ? new Date(s.expires_at).getTime() <= Date.now() : false;
    if (!s || s.sender_id !== user.id || s.recipient_id !== recipientId || s.status !== "active" || expired) {
      return NextResponse.json({ code: "invalid_share" }, { status: 403 });
    }
  }

  const conversation = await getOrCreateConversation(admin, user.id, recipientId);
  if (!conversation) return NextResponse.json({ code: "conversation_failed" }, { status: 500 });

  const { data: message, error } = await admin
    .from("messages")
    .insert({
      conversation_id: conversation.id,
      sender_id: user.id,
      body: text || null,
      attachment_share_id: shareId,
    })
    .select("id, created_at")
    .maybeSingle();
  if (error || !message) return NextResponse.json({ code: "send_failed" }, { status: 500 });

  await notifyUser(admin, {
    userId: recipientId,
    type: shareId ? "file_shared" : "message",
    title: shareId ? "New shared file" : "New message",
    body: shareId ? "A friend shared a file with you." : "You have a new message on FileFlow.",
    link: `/app/chat/${user.id}`,
    actorId: user.id,
    entityId: (message as { id: string }).id,
  });

  return NextResponse.json({ message });
}
