import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notifications";
import {
  countSince, loadVisiblePost, minutesAgoISO, recomputePostCounts,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIKES_MAX_PER_HOUR = 300;

async function authed() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: NextResponse.json({ code: "unauthorized" }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  return { user: userData.user, admin };
}

async function freshCounts(admin: SupabaseClient, postId: string) {
  const { data } = await admin.from("community_posts").select("like_count").eq("id", postId).maybeSingle();
  return (data as { like_count: number } | null)?.like_count ?? 0;
}

/** POST /api/community/posts/:id/like — one like per user per post
 *  (PK-enforced, duplicate-safe). Self-likes are rejected. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const visible = await loadVisiblePost(admin, id, user.id);
  if (!visible) return NextResponse.json({ code: "not_found" }, { status: 404 });
  if (visible.post.author_id === user.id) {
    return NextResponse.json({ code: "self_like", message: "You can’t like your own post." }, { status: 400 });
  }
  const recent = await countSince(admin, "community_likes", "user_id", user.id, minutesAgoISO(60));
  if (recent >= LIKES_MAX_PER_HOUR) {
    return NextResponse.json({ code: "rate_limited", message: "You’re liking too quickly right now. Please wait a little." }, { status: 429 });
  }

  const { error } = await admin.from("community_likes").insert({ user_id: user.id, post_id: id });
  const inserted = !error;
  if (error && (error as { code?: string }).code !== "23505") {
    return NextResponse.json({ code: "like_failed" }, { status: 500 });
  }
  await recomputePostCounts(admin, id);
  if (inserted) {
    await notifyUser(admin, {
      userId: visible.post.author_id,
      type: "post_liked",
      title: "Your post was liked",
      body: `“${visible.post.title}” received a like.`,
      link: `/app/community/post/${id}`,
      actorId: user.id,
    });
  }
  return NextResponse.json({ liked: true, likeCount: await freshCounts(admin, id) });
}

/** DELETE /api/community/posts/:id/like */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  await admin.from("community_likes").delete().eq("user_id", user.id).eq("post_id", id);
  await recomputePostCounts(admin, id);
  return NextResponse.json({ liked: false, likeCount: await freshCounts(admin, id) });
}
