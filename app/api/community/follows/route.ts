import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { notifyUser } from "@/lib/notifications";
import {
  blockedEitherWay, canViewProfileContent, countSince, followStatus,
  getProfile, getProfileByUsername, getProfiles, minutesAgoISO, shapeCreator,
  verifiedCreatorIds, type FollowStatus,
} from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FOLLOW_MAX_PER_HOUR = 100;

async function authed() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: NextResponse.json({ code: "unauthorized" }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  return { user: userData.user, admin };
}

/** POST /api/community/follows {userId} — follow a creator, or request
 *  to follow a private profile. Idempotent; blocks and rate limits
 *  enforced server-side; the unique constraint makes concurrent
 *  duplicates resolve to a single relationship row. */
export async function POST(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
  const targetId = typeof body?.userId === "string" ? body.userId : "";
  if (!targetId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  if (targetId === user.id) {
    return NextResponse.json({ code: "self_follow", message: "You can’t follow yourself." }, { status: 400 });
  }
  const target = await getProfile(admin, targetId);
  if (!target || !target.username) return NextResponse.json({ code: "not_found" }, { status: 404 });

  const existing = await followStatus(admin, user.id, targetId);
  if (existing) return NextResponse.json({ status: existing });

  if (await blockedEitherWay(admin, user.id, targetId)) {
    return NextResponse.json({ code: "blocked", message: "You can’t follow this creator." }, { status: 403 });
  }
  const recent = await countSince(admin, "creator_follows", "follower_id", user.id, minutesAgoISO(60));
  if (recent >= FOLLOW_MAX_PER_HOUR) {
    return NextResponse.json({ code: "rate_limited", message: "You’re following creators too quickly right now. Please wait a little and try again." }, { status: 429 });
  }

  const isPublic = target.is_profile_public !== false;
  const status: "accepted" | "pending" = isPublic ? "accepted" : "pending";
  const { error } = await admin.from("creator_follows").insert({
    follower_id: user.id,
    followee_id: targetId,
    status,
  });
  if (error) {
    // Concurrent duplicate: the unique constraint kept one row; report it.
    const nowStatus = await followStatus(admin, user.id, targetId);
    if (nowStatus) return NextResponse.json({ status: nowStatus });
    return NextResponse.json({ code: "follow_failed" }, { status: 500 });
  }

  const myProfile = await getProfile(admin, user.id);
  const myName = myProfile?.display_name?.trim() || myProfile?.username || "Someone";
  await notifyUser(admin, {
    userId: targetId,
    type: isPublic ? "follower_new" : "follow_request",
    title: isPublic ? "New follower" : "New follow request",
    body: isPublic
      ? `${myName} started following you.`
      : `${myName} requested to follow you. Review it on their profile.`,
    link: `/app/community/profile/${target.username}`,
    actorId: user.id,
  });
  return NextResponse.json({ status });
}

/** DELETE /api/community/follows?userId=… — unfollow, or cancel a
 *  pending follow request. */
export async function DELETE(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const targetId = new URL(request.url).searchParams.get("userId") ?? "";
  if (!targetId) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  await admin
    .from("creator_follows")
    .delete()
    .eq("follower_id", user.id)
    .eq("followee_id", targetId);
  return NextResponse.json({ ok: true });
}

/** GET /api/community/follows?username=…&kind=followers|following —
 *  accepted-connection lists, hidden for private profiles unless the
 *  viewer is the owner or an accepted follower. */
export async function GET(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const url = new URL(request.url);
  const username = (url.searchParams.get("username") ?? "").toLowerCase();
  const kind = url.searchParams.get("kind") === "following" ? "following" : "followers";
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 30) || 30));
  const offset = Math.min(500, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));
  if (!username) return NextResponse.json({ code: "invalid_request" }, { status: 400 });

  const target = await getProfileByUsername(admin, username);
  if (!target) return NextResponse.json({ code: "not_found" }, { status: 404 });

  // Owner-only pending follow-request inbox (?pending=1).
  if (url.searchParams.get("pending") === "1") {
    if (target.id !== user.id) {
      return NextResponse.json({ code: "forbidden" }, { status: 403 });
    }
    const { data: pendingRows } = await admin
      .from("creator_follows")
      .select("id, follower_id, created_at")
      .eq("followee_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50);
    const rows = (pendingRows ?? []) as Array<{ id: string; follower_id: string; created_at: string }>;
    const profiles = await getProfiles(admin, rows.map((r) => r.follower_id));
    const verified = await verifiedCreatorIds(admin, rows.map((r) => r.follower_id));
    return NextResponse.json({
      requests: rows.flatMap((r) => {
        const creator = profiles.get(r.follower_id);
        if (!creator) return [];
        return [{
          followId: r.id,
          createdAt: r.created_at,
          creator: shapeCreator(creator, verified.has(r.follower_id)),
        }];
      }),
    });
  }

  const mine = target.id === user.id;
  const myFollow: FollowStatus = mine ? "accepted" : await followStatus(admin, user.id, target.id);
  if (!canViewProfileContent(user.id, target, myFollow)) {
    return NextResponse.json({ code: "private_profile", message: "This creator’s connections are private." }, { status: 403 });
  }

  const column = kind === "followers" ? "followee_id" : "follower_id";
  const otherColumn = kind === "followers" ? "follower_id" : "followee_id";
  const { data, count } = await admin
    .from("creator_follows")
    .select(otherColumn, { count: "exact" })
    .eq(column, target.id)
    .eq("status", "accepted")
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  const ids = ((data ?? []) as Array<Record<string, string>>).map((r) => r[otherColumn]);
  const [profiles, verified, myFollows] = await Promise.all([
    getProfiles(admin, ids),
    verifiedCreatorIds(admin, ids),
    ids.length
      ? admin.from("creator_follows").select("followee_id, status").eq("follower_id", user.id).in("followee_id", ids)
      : Promise.resolve({ data: [] }),
  ]);
  const myStatusById = new Map<string, string>(
    (((myFollows as { data: Array<{ followee_id: string; status: string }> }).data ?? []) as Array<{
      followee_id: string;
      status: string;
    }>).map((r) => [r.followee_id, r.status])
  );
  const creators = ids
    .map((id) => profiles.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => ({ ...shapeCreator(p, verified.has(p.id)), followStatus: myStatusById.get(p.id) ?? null }));
  return NextResponse.json({ creators, total: count ?? 0 });
}
