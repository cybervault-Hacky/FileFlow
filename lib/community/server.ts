/**
 * Server-only Community helpers. Every Community API route verifies the
 * session here, reads/writes with the service role, and re-checks
 * ownership, blocks, profile privacy, and post visibility explicitly —
 * RLS policies in the migration mirror the same rules as defence in
 * depth. Verification tables are deny-all to clients by design; only
 * these routes (applicant-scoped or Developer-verified) may touch them.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { notifyUser } from "@/lib/notifications";
import type { CreatorTrustSignals } from "@/lib/community/trust-analysis";

export interface CommunityProfileRow {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_id: string | null;
  avatar_url: string | null;
  frame_id: string | null;
  bio: string | null;
  website_url: string | null;
  github_url: string | null;
  portfolio_url: string | null;
  twitter_url: string | null;
  linkedin_url: string | null;
  cover_url: string | null;
  cover_preset: string | null;
  creator_category: string | null;
  is_profile_public: boolean | null;
  created_at: string | null;
}

const PROFILE_COLS =
  "id, username, display_name, avatar_id, avatar_url, frame_id, bio, website_url, github_url, portfolio_url, twitter_url, linkedin_url, cover_url, cover_preset, creator_category, is_profile_public, created_at";

export async function getProfile(admin: SupabaseClient, userId: string): Promise<CommunityProfileRow | null> {
  const { data } = await admin.from("profiles").select(PROFILE_COLS).eq("id", userId).maybeSingle();
  return (data as CommunityProfileRow | null) ?? null;
}

export async function getProfileByUsername(
  admin: SupabaseClient,
  username: string
): Promise<CommunityProfileRow | null> {
  const clean = username.trim().toLowerCase();
  const { data } = await admin
    .from("profiles")
    .select(PROFILE_COLS)
    .ilike("username", clean)
    .maybeSingle();
  return (data as CommunityProfileRow | null) ?? null;
}

export async function getProfiles(admin: SupabaseClient, ids: string[]): Promise<Map<string, CommunityProfileRow>> {
  const out = new Map<string, CommunityProfileRow>();
  if (!ids.length) return out;
  const { data } = await admin.from("profiles").select(PROFILE_COLS).in("id", ids);
  for (const r of (data ?? []) as CommunityProfileRow[]) out.set(r.id, r);
  return out;
}

/** Active Verified Creator badges among these users. */
export async function verifiedCreatorIds(admin: SupabaseClient, ids: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!ids.length) return out;
  const { data } = await admin
    .from("creator_verification_badges")
    .select("user_id")
    .eq("status", "active")
    .in("user_id", ids);
  for (const r of (data ?? []) as Array<{ user_id: string }>) out.add(r.user_id);
  return out;
}

export async function blockedEitherWay(admin: SupabaseClient, a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const { data } = await admin
    .from("blocks")
    .select("blocker_id")
    .or(
      `and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`
    )
    .limit(1);
  return (data ?? []).length > 0;
}

export type FollowStatus = "pending" | "accepted" | null;

export async function followStatus(
  admin: SupabaseClient,
  followerId: string,
  followeeId: string
): Promise<FollowStatus> {
  const { data } = await admin
    .from("creator_follows")
    .select("status")
    .eq("follower_id", followerId)
    .eq("followee_id", followeeId)
    .maybeSingle();
  const s = (data as { status: string } | null)?.status;
  return s === "pending" || s === "accepted" ? s : null;
}

/** Profile privacy gate: own profile, public profile, or accepted follower. */
export function canViewProfileContent(
  viewerId: string,
  profile: CommunityProfileRow,
  viewerFollowStatus: FollowStatus
): boolean {
  if (profile.id === viewerId) return true;
  if (profile.is_profile_public !== false) return true;
  return viewerFollowStatus === "accepted";
}

export interface ShapedCreator {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarId: string | null;
  avatarUrl: string | null;
  frameId: string | null;
  bio: string | null;
  websiteUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  twitterUrl: string | null;
  linkedinUrl: string | null;
  coverUrl: string | null;
  coverPreset: string | null;
  creatorCategory: string | null;
  isProfilePublic: boolean;
  verifiedCreator: boolean;
  joinedAt: string | null;
  badges?: string[];
}

export function shapeCreator(
  row: CommunityProfileRow,
  verified: boolean,
  badges: string[] = []
): ShapedCreator {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarId: row.avatar_id,
    avatarUrl: row.avatar_url ?? null,
    frameId: row.frame_id ?? "frame-none",
    bio: row.bio,
    websiteUrl: row.website_url,
    githubUrl: row.github_url ?? null,
    portfolioUrl: row.portfolio_url ?? null,
    twitterUrl: row.twitter_url ?? null,
    linkedinUrl: row.linkedin_url ?? null,
    coverUrl: row.cover_url ?? null,
    coverPreset: row.cover_preset ?? "midnight",
    creatorCategory: row.creator_category,
    isProfilePublic: row.is_profile_public !== false,
    verifiedCreator: verified,
    joinedAt: row.created_at,
    badges,
  };
}

/** DB-window rate limiter: count rows created by this user since `sinceISO`. */
export async function countSince(
  admin: SupabaseClient,
  table: string,
  userColumn: string,
  userId: string,
  sinceISO: string
): Promise<number> {
  const { count } = await admin
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq(userColumn, userId)
    .gte("created_at", sinceISO);
  return count ?? 0;
}

export function minutesAgoISO(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/** Recompute denormalized like/bookmark counters from the source rows. */
export async function recomputePostCounts(admin: SupabaseClient, postId: string): Promise<void> {
  const [{ count: likes }, { count: bookmarks }] = await Promise.all([
    admin.from("community_likes").select("user_id", { count: "exact", head: true }).eq("post_id", postId),
    admin.from("community_bookmarks").select("user_id", { count: "exact", head: true }).eq("post_id", postId),
  ]);
  await admin
    .from("community_posts")
    .update({
      like_count: likes ?? 0,
      bookmark_count: bookmarks ?? 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", postId);
}

export interface CommunityPostRow {
  id: string;
  author_id: string;
  type: string;
  title: string;
  body: string | null;
  category: string | null;
  status: string;
  visibility: string;
  external_url: string | null;
  workflow_config: { name?: string; steps?: unknown[] } | null;
  like_count: number;
  bookmark_count: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}

export const POST_COLS =
  "id, author_id, type, title, body, category, status, visibility, external_url, workflow_config, like_count, bookmark_count, created_at, updated_at, published_at";

export interface ShapedPost {
  id: string;
  type: string;
  title: string;
  body: string | null;
  category: string | null;
  status: string;
  visibility: string;
  externalUrl: string | null;
  workflow: { name: string; stepCount: number; steps?: unknown[] } | null;
  likeCount: number;
  bookmarkCount: number;
  publishedAt: string | null;
  createdAt: string;
  author: ShapedCreator;
  imageUrl: string | null;
  assetCount: number;
  likedByMe: boolean;
  bookmarkedByMe: boolean;
  mine: boolean;
}

const ASSET_URL_TTL_SECONDS = 3600;

export async function shapePosts(
  admin: SupabaseClient,
  posts: CommunityPostRow[],
  viewerId: string,
  opts: { includeWorkflowConfig?: boolean } = {}
): Promise<ShapedPost[]> {
  if (!posts.length) return [];
  const postIds = posts.map((p) => p.id);
  const authorIds = [...new Set(posts.map((p) => p.author_id))];
  const [profiles, verified, likes, bookmarks, assets] = await Promise.all([
    getProfiles(admin, authorIds),
    verifiedCreatorIds(admin, authorIds),
    admin.from("community_likes").select("post_id").eq("user_id", viewerId).in("post_id", postIds),
    admin.from("community_bookmarks").select("post_id").eq("user_id", viewerId).in("post_id", postIds),
    admin
      .from("community_post_assets")
      .select("post_id, storage_path, kind")
      .in("post_id", postIds)
      .order("created_at", { ascending: true }),
  ]);
  const likedSet = new Set(((likes.data ?? []) as Array<{ post_id: string }>).map((r) => r.post_id));
  const bookmarkedSet = new Set(
    ((bookmarks.data ?? []) as Array<{ post_id: string }>).map((r) => r.post_id)
  );
  const assetsByPost = new Map<string, Array<{ storage_path: string; kind: string }>>();
  for (const a of (assets.data ?? []) as Array<{ post_id: string; storage_path: string; kind: string }>) {
    const list = assetsByPost.get(a.post_id) ?? [];
    list.push(a);
    assetsByPost.set(a.post_id, list);
  }

  const shaped: ShapedPost[] = [];
  for (const post of posts) {
    const author = profiles.get(post.author_id);
    if (!author) continue;
    const postAssets = assetsByPost.get(post.id) ?? [];
    const firstImage = postAssets.find((a) => a.kind === "image");
    let imageUrl: string | null = null;
    if (firstImage) {
      const { data } = await admin.storage
        .from("community-assets")
        .createSignedUrl(firstImage.storage_path, ASSET_URL_TTL_SECONDS);
      imageUrl = data?.signedUrl ?? null;
    }
    const cfg = post.workflow_config;
    const stepCount = Array.isArray(cfg?.steps) ? cfg.steps.length : 0;
    shaped.push({
      id: post.id,
      type: post.type,
      title: post.title,
      body: post.body,
      category: post.category,
      status: post.status,
      visibility: post.visibility,
      externalUrl: post.external_url,
      workflow: cfg
        ? {
            name: typeof cfg.name === "string" ? cfg.name : post.title,
            stepCount,
            ...(opts.includeWorkflowConfig ? { steps: cfg.steps ?? [] } : {}),
          }
        : null,
      likeCount: post.like_count,
      bookmarkCount: post.bookmark_count,
      publishedAt: post.published_at,
      createdAt: post.created_at,
      author: shapeCreator(author, verified.has(post.author_id)),
      imageUrl,
      assetCount: postAssets.length,
      likedByMe: likedSet.has(post.id),
      bookmarkedByMe: bookmarkedSet.has(post.id),
      mine: post.author_id === viewerId,
    });
  }
  return shaped;
}

export interface VisiblePost {
  post: CommunityPostRow;
  author: CommunityProfileRow;
  followStatus: FollowStatus;
}

/**
 * Load a post the viewer may see, or null (→ 404 without leaking
 * existence): drafts are owner-only; private profiles and
 * followers-only visibility require an accepted follow; blocks hide
 * everything in both directions.
 */
export async function loadVisiblePost(
  admin: SupabaseClient,
  postId: string,
  viewerId: string
): Promise<VisiblePost | null> {
  const { data } = await admin.from("community_posts").select(POST_COLS).eq("id", postId).maybeSingle();
  const post = data as CommunityPostRow | null;
  if (!post) return null;
  if (post.author_id === viewerId) {
    const author = await getProfile(admin, post.author_id);
    return author ? { post, author, followStatus: "accepted" } : null;
  }
  if (post.status !== "published") return null;
  if (await blockedEitherWay(admin, viewerId, post.author_id)) return null;
  const author = await getProfile(admin, post.author_id);
  if (!author) return null;
  const follow = await followStatus(admin, viewerId, post.author_id);
  if (!canViewProfileContent(viewerId, author, follow)) return null;
  if (post.visibility === "private") return null;
  if (post.visibility === "followers" && follow !== "accepted") return null;
  return { post, author, followStatus: follow };
}

/** Notify the Developer account (verification inbox) — best-effort. */
export async function notifyDeveloperVerification(
  admin: SupabaseClient,
  title: string,
  body: string
): Promise<void> {
  try {
    const { data } = await admin.from("developer_accounts").select("user_id").limit(1);
    let devId = (data?.[0] as { user_id: string } | undefined)?.user_id;

    if (!devId) {
      const { data: profile } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", "developer")
        .maybeSingle();
      devId = profile?.id;
    }

    if (!devId) return;
    await notifyUser(admin, {
      userId: devId,
      type: "verification_received",
      title,
      body,
      link: "/app/developer/verification",
    });
  } catch {
    /* best-effort */
  }
}

export async function recordVerificationAudit(
  admin: SupabaseClient,
  requestId: string | null,
  actorId: string | null,
  action: string,
  detail: Record<string, unknown> = {}
): Promise<void> {
  try {
    await admin.from("creator_verification_audit").insert({
      request_id: requestId,
      actor_id: actorId,
      action,
      detail,
    });
  } catch {
    /* audit writes are best-effort mirrors; primary writes still stand */
  }
}

/** Gather the real database signals the deterministic trust analysis reads. */
export async function gatherTrustSignals(
  admin: SupabaseClient,
  applicantId: string,
  request: {
    portfolio_url: string | null;
    website_url: string | null;
    social_links: unknown;
    ownership_statement: string | null;
  },
  evidenceCount: number
): Promise<CreatorTrustSignals> {
  const [{ data: authUser }, profile] = await Promise.all([
    admin.auth.admin.getUserById(applicantId).catch(() => ({ data: { user: null } })),
    getProfile(admin, applicantId),
  ]);
  const user = (authUser as { user?: { email?: string; email_confirmed_at?: string | null; created_at?: string } | null })
    ?.user;
  const email = user?.email ?? null;
  const emailDomain = email && email.includes("@") ? email.split("@").pop()?.toLowerCase() ?? null : null;

  const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [
    postsRes,
    followersRes,
    follows24Res,
    reportsRes,
    restrictionsRes,
  ] = await Promise.all([
    admin
      .from("community_posts")
      .select("type, like_count, bookmark_count")
      .eq("author_id", applicantId)
      .eq("status", "published"),
    admin
      .from("creator_follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("followee_id", applicantId)
      .eq("status", "accepted"),
    admin
      .from("creator_follows")
      .select("id", { count: "exact", head: true })
      .eq("follower_id", applicantId)
      .gte("created_at", since24h),
    admin
      .from("moderation_reports")
      .select("id", { count: "exact", head: true })
      .eq("reported_id", applicantId),
    admin
      .from("account_restrictions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", applicantId),
  ]);
  const published = (postsRes.data ?? []) as Array<{
    type: string;
    like_count: number;
    bookmark_count: number;
  }>;
  const socialLinks = Array.isArray(request.social_links) ? request.social_links : [];

  return {
    emailConfirmed: Boolean(user?.email_confirmed_at),
    emailDomain,
    accountCreatedAt: user?.created_at ?? profile?.created_at ?? null,
    hasBio: Boolean(profile?.bio?.trim()),
    hasWebsite: Boolean(profile?.website_url),
    hasCategory: Boolean(profile?.creator_category),
    portfolioUrl: request.portfolio_url,
    websiteUrl: request.website_url,
    socialLinkCount: socialLinks.length,
    evidenceCount,
    hasOwnershipStatement: Boolean(request.ownership_statement?.trim()),
    publishedPosts: published.length,
    publishedWorkflows: published.filter((p) => p.type === "workflow").length,
    likesReceived: published.reduce((s, p) => s + (p.like_count ?? 0), 0),
    bookmarksReceived: published.reduce((s, p) => s + (p.bookmark_count ?? 0), 0),
    followers: followersRes.count ?? 0,
    followsLast24h: follows24Res.count ?? 0,
    reportsAgainst: reportsRes.count ?? 0,
    confirmedViolations: restrictionsRes.count ?? 0,
  };
}
