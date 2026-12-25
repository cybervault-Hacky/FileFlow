import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/shares/[id]/download — short-lived (60s) signed URL for an
 * ACTIVE share, issued only to its sender or recipient. The bucket is
 * private; no public URLs ever exist.
 */
export async function GET(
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
    .select("sender_id, recipient_id, storage_path, status, mime_type")
    .eq("id", id)
    .maybeSingle();
  const s = share as
    | { sender_id: string; recipient_id: string; storage_path: string; status: string; mime_type: string }
    | null;
  if (!s || (s.sender_id !== user.id && s.recipient_id !== user.id)) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }
  if (s.status !== "active") {
    return NextResponse.json({ code: "share_revoked" }, { status: 410 });
  }

  const { data, error } = await admin.storage
    .from("shared-files")
    .createSignedUrl(s.storage_path, 60);
  if (error || !data) return NextResponse.json({ code: "sign_failed" }, { status: 500 });
  return NextResponse.json({ url: data.signedUrl, expiresInSeconds: 60 });
}
