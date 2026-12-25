import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { findConversation } from "@/lib/social/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/messages/read {userId} — mark everything from this peer read
 *  (drives genuine read receipts + unread counts). */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
  const peerId = typeof body?.userId === "string" ? body.userId : "";
  if (!peerId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "chat_not_configured" }, { status: 503 });

  const conversation = await findConversation(admin, user.id, peerId);
  if (!conversation) return NextResponse.json({ ok: true, marked: 0 });
  const { error } = await admin
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversation.id)
    .eq("sender_id", peerId)
    .is("read_at", null);
  if (error) return NextResponse.json({ code: "mark_read_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
