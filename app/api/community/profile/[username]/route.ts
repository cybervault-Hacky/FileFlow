import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  blockedEitherWay, canViewProfileContent, followStatus, getProfileByUsername,
  shapeCreator, shapePosts, verifiedCreatorIds, type CommunityPostRow,
} from "@/lib/community/server";
import { resolveUserBadgeIds } from "@/lib/community/badges";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/community/profile/:username — public creator profile with
 *  privacy gating: private profiles expose only basic identity to
 *  non-followers (no bio/website/posts); blocks hide content entirely. */
export async function GET(request: Request, { params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const viewer = userData.user;
  if (!viewer) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "community_not_configured" }, { status: 503 });

  const target = await getProfileByUsername(admin, username.toLowerCase());
  if (!target || !target.username) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const [verifiedSet, badges] = await Promise.all([
    verifiedCreatorIds(admin, [target.id]),
    resolveUserBadgeIds(admin, target.id, null),
  ]);
  const base = shapeCreator(target, verifiedSet.has(target.id), badges);
  const mine = target.id === viewer.id;

  if (!mine && (await blockedEitherWay(admin, viewer.id, target.id))) {
    return NextResponse.json({
      creator: { ...base, bio: null, websiteUrl: null },
      restricted: true,
      reason: "blocked",
      mine: false,
      followStatus: null,
      followsYou: false,
      followerCount: null,
      followingCount: null,
      publishedCount: null,
      resourceCount: null,
      posts: [],
    });
  }

  const [myFollow, theirFollow] = await Promise.all([
    followStatus(admin, viewer.id, target.id),
    followStatus(admin, target.id, viewer.id),
  ]);
  const canView = canViewProfileContent(viewer.id, target, myFollow);

  const visibilitySet = mine
    ? ["public", "followers", "private"]
    : myFollow === "accepted"
      ? ["public", "followers"]
      : ["public"];

  const url = new URL(request.url);
  const offset = Math.min(200, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));
  const limit = Math.min(24, Math.max(1, Number(url.searchParams.get("limit") ?? 20) || 20));

  const [{ count: followers }, { count: following }, postsQuery] = await Promise.all([
    admin.from("creator_follows").select("id", { count: "exact", head: true }).eq("followee_id", target.id).eq("status", "accepted"),
    admin.from("creator_follows").select("id", { count: "exact", head: true }).eq("follower_id", target.id).eq("status", "accepted"),
    canView
      ? admin
          .from("community_posts")
          .select("*", { count: "exact" })
          .eq("author_id", target.id)
          .eq("status", "published")
          .in("visibility", visibilitySet)
          .order("published_at", { ascending: false })
          .range(offset, offset + limit - 1)
      : Promise.resolve({ data: [], count: 0, error: null }),
  ]);

  const rows = (postsQuery.data ?? []) as CommunityPostRow[];
  const posts = canView ? await shapePosts(admin, rows, viewer.id) : [];
  const resourceCount = posts.filter((p) => p.type === "resource" || p.type === "workflow").length;

  return NextResponse.json({
    creator: canView ? base : { ...base, bio: null, websiteUrl: null },
    restricted: !canView,
    reason: canView ? null : "private_profile",
    mine,
    followStatus: myFollow,
    followsYou: theirFollow === "accepted",
    followerCount: followers ?? 0,
    followingCount: following ?? 0,
    publishedCount: postsQuery.count ?? 0,
    resourceCount: canView ? resourceCount : null,
    posts,
  });
}
