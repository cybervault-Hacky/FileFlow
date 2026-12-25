import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadVisiblePost, recomputePostCounts } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authed() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: NextResponse.json({ code: "unauthorized" }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  return { user: userData.user, admin };
}

/** POST /api/community/posts/:id/bookmark — private save (PK-unique,
 *  duplicate-safe). Bookmarks are visible only to their owner. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const visible = await loadVisiblePost(admin, id, user.id);
  if (!visible) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const { error } = await admin.from("community_bookmarks").insert({ user_id: user.id, post_id: id });
  if (error && (error as { code?: string }).code !== "23505") {
    return NextResponse.json({ code: "bookmark_failed" }, { status: 500 });
  }
  await recomputePostCounts(admin, id);
  const { data } = await admin.from("community_posts").select("bookmark_count").eq("id", id).maybeSingle();
  return NextResponse.json({ bookmarked: true, bookmarkCount: (data as { bookmark_count: number } | null)?.bookmark_count ?? 0 });
}

/** DELETE /api/community/posts/:id/bookmark */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  await admin.from("community_bookmarks").delete().eq("user_id", user.id).eq("post_id", id);
  await recomputePostCounts(admin, id);
  const { data } = await admin.from("community_posts").select("bookmark_count").eq("id", id).maybeSingle();
  return NextResponse.json({ bookmarked: false, bookmarkCount: (data as { bookmark_count: number } | null)?.bookmark_count ?? 0 });
}
