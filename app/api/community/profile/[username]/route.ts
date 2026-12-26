import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  blockedEitherWay, canViewProfileContent, followStatus, getProfileByUsername,
  shapeCreator, shapePosts, verifiedCreatorIds, type CommunityPostRow,
} from "@/lib/community/server";
import { resolveUserBadgeIds } from "@/lib/community/badges";
import { resolveUserReputation } from "@/lib/community/reputation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/community/profile/:username — public creator portfolio with
 *  privacy gating, reputation score, badges, posts, and public collections. */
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

  const [verifiedSet, badges, reputation] = await Promise.all([
    verifiedCreatorIds(admin, [target.id]),
    resolveUserBadgeIds(admin, target.id, null),
    resolveUserReputation(admin, target.id),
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
      workflowCount: null,
      discussionCount: null,
      reputation: null,
      publicCollections: [],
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
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 30) || 30));

  const [{ count: followers }, { count: following }, postsQuery, collectionsQuery] = await Promise.all([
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
    canView
      ? admin
          .from("community_collections")
          .select("id, title, description, is_public, cover_preset, cover_url, created_at, updated_at")
          .eq("owner_id", target.id)
          .eq("is_public", true)
          .order("updated_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const rows = (postsQuery.data ?? []) as CommunityPostRow[];
  const posts = canView ? await shapePosts(admin, rows, viewer.id) : [];

  // Calculate accurate total counts for each category across all published visible posts
  let workflowCount = 0;
  let resourceCount = 0;
  let discussionCount = 0;

  if (canView) {
    const { data: allTypes } = await admin
      .from("community_posts")
      .select("type")
      .eq("author_id", target.id)
      .eq("status", "published")
      .in("visibility", visibilitySet);

    for (const t of (allTypes ?? []) as Array<{ type: string }>) {
      if (t.type === "workflow") workflowCount++;
      else if (t.type === "resource") resourceCount++;
      else discussionCount++;
    }
  }

  // Format public collections with counts
  type ColRow = {
    id: string;
    title: string;
    description: string | null;
    is_public: boolean;
    cover_preset?: string | null;
    cover_url?: string | null;
    created_at: string;
    updated_at: string;
  };
  const colRows = (collectionsQuery.data ?? []) as ColRow[];
  let publicCollections: Array<{
    id: string;
    title: string;
    description: string | null;
    isPublic: boolean;
    coverPreset: string;
    coverUrl: string | null;
    itemCount: number;
    createdAt: string;
  }> = [];

  if (canView && colRows.length) {
    const colIds = colRows.map((c) => c.id);
    const { data: itemCounts } = await admin
      .from("community_collection_items")
      .select("collection_id")
      .in("collection_id", colIds);

    const countsMap = new Map<string, number>();
    for (const item of (itemCounts ?? []) as Array<{ collection_id: string }>) {
      countsMap.set(item.collection_id, (countsMap.get(item.collection_id) ?? 0) + 1);
    }

    publicCollections = colRows.map((c) => ({
      id: c.id,
      title: c.title,
      description: c.description,
      isPublic: c.is_public,
      coverPreset: c.cover_preset ?? "midnight",
      coverUrl: c.cover_url ?? null,
      itemCount: countsMap.get(c.id) ?? 0,
      createdAt: c.created_at,
    }));
  }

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
    workflowCount: canView ? workflowCount : null,
    resourceCount: canView ? resourceCount : null,
    discussionCount: canView ? discussionCount : null,
    reputation: canView ? reputation : null,
    publicCollections: canView ? publicCollections : [],
    posts,
  });
}
