import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/shares/[id]/revoke — sender revokes: marks the share revoked
 *  and deletes the stored object (best-effort) so it can no longer be
 *  downloaded. Notifies the recipient. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });

  const { data: share } = await admin
    .from("file_shares")
    .select("sender_id, recipient_id, storage_path, filename, status")
    .eq("id", id)
    .maybeSingle();
  const s = share as
    | { sender_id: string; recipient_id: string; storage_path: string; filename: string; status: string }
    | null;
  if (!s || s.sender_id !== user.id) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }
  if (s.status !== "revoked") {
    const { error: revokeError } = await admin
      .from("file_shares")
      .update({ status: "revoked", revoked_at: new Date().toISOString() })
      .eq("id", id);
    if (revokeError) {
      return NextResponse.json({ code: "revoke_failed" }, { status: 500 });
    }
    await admin.storage.from("shared-files").remove([s.storage_path]).catch(() => undefined);
    await notifyUser(admin, {
      userId: s.recipient_id,
      type: "share_revoked",
      title: "A shared file was revoked",
      body: `“${s.filename}” is no longer available.`,
      link: "/app/chat",
      actorId: user.id,
      entityId: s.sender_id === user.id ? id : null,
    });
  }
  return NextResponse.json({ status: "revoked" });
}
