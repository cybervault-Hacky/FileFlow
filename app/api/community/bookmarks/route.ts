import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  loadVisiblePost, POST_COLS, shapePosts, type CommunityPostRow,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/community/bookmarks — my private saved posts, newest save
 *  first. Posts that are no longer visible to me (unpublished, author
 *  went private, blocked) silently drop out. */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const limit = Math.min(24, Math.max(1, Number(url.searchParams.get("limit") ?? 12) || 12));
  const offset = Math.min(500, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));

  const { data: rows } = await admin
    .from("community_bookmarks")
    .select("post_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  const ids = ((rows ?? []) as Array<{ post_id: string }>).map((r) => r.post_id);
  if (!ids.length) return NextResponse.json({ posts: [] });

  const { data: postRows } = await admin.from("community_posts").select(POST_COLS).in("id", ids);
  const byId = new Map(((postRows ?? []) as CommunityPostRow[]).map((p) => [p.id, p]));
  const visible: CommunityPostRow[] = [];
  for (const pid of ids) {
    const v = await loadVisiblePost(admin, pid, user.id);
    const row = byId.get(pid);
    if (v && row) visible.push(row);
  }
  const posts = await shapePosts(admin, visible, user.id);
  return NextResponse.json({ posts });
}
