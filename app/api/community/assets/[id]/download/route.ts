import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadVisiblePost } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/community/assets/:id/download — mint a 1-hour signed URL
 *  for a post attachment, but only after the same visibility gate as
 *  the post itself. The bucket stays private; no public URLs exist. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const { data: asset } = await admin
    .from("community_post_assets")
    .select("post_id, storage_path, filename")
    .eq("id", id)
    .maybeSingle();
  const a = asset as { post_id: string; storage_path: string; filename: string } | null;
  if (!a) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const visible = await loadVisiblePost(admin, a.post_id, user.id);
  if (!visible) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { data, error } = await admin.storage
    .from("community-assets")
    .createSignedUrl(a.storage_path, 3600);
  if (error || !data) return NextResponse.json({ code: "sign_failed" }, { status: 500 });
  return NextResponse.json({ url: data.signedUrl, filename: a.filename, expiresInSeconds: 3600 });
}
