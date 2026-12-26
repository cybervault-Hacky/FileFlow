/**
 * Browser client for the Community APIs. Every call is same-origin and
 * credentialed; failures throw an Error carrying the server's honest
 * message so surfaces can show it verbatim instead of faking success.
 */

export interface Creator {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarId: string | null;
  avatarUrl?: string | null;
  frameId?: string | null;
  bio: string | null;
  websiteUrl: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  twitterUrl?: string | null;
  linkedinUrl?: string | null;
  coverUrl?: string | null;
  coverPreset?: string | null;
  creatorCategory: string | null;
  isProfilePublic: boolean;
  verifiedCreator: boolean;
  joinedAt: string | null;
  badges?: string[];
}

export interface Post {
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
  author: Creator;
  imageUrl: string | null;
  assetCount: number;
  likedByMe: boolean;
  bookmarkedByMe: boolean;
  mine: boolean;
}

export interface PostAsset {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  kind: string;
  createdAt: string;
  url: string | null;
}

export interface ProfileResponse {
  creator: Creator;
  restricted: boolean;
  reason: string | null;
  mine: boolean;
  followStatus: "accepted" | "pending" | null;
  followsYou: boolean;
  followerCount: number | null;
  followingCount: number | null;
  publishedCount: number | null;
  resourceCount: number | null;
  workflowCount: number | null;
  discussionCount: number | null;
  reputation: {
    score: number;
    level: number;
    title: string;
    badge: string;
    breakdown: {
      verificationPoints: number;
      resourcePoints: number;
      workflowPoints: number;
      contributionPoints: number;
      processingPoints: number;
      badgePoints: number;
    };
  } | null;
  publicCollections: Array<{
    id: string;
    title: string;
    description: string | null;
    isPublic: boolean;
    coverPreset: string;
    coverUrl: string | null;
    itemCount: number;
    createdAt: string;
  }>;
  posts: Post[];
}

export interface Collection {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin", ...init });
  } catch {
    throw new Error("Network problem — check your connection and try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok) {
    throw new Error(data?.message || `Request failed (${res.status}). Please try again.`);
  }
  return data as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/* ------------------------------------------------ profile + follows */

export function fetchCreatorProfile(username: string): Promise<ProfileResponse> {
  return req<ProfileResponse>(`/api/community/profile/${encodeURIComponent(username)}`);
}

export function updateMyProfile(patch: {
  bio?: string | null;
  websiteUrl?: string | null;
  creatorCategory?: string | null;
  isProfilePublic?: boolean;
}): Promise<{ creator: Creator }> {
  return req("/api/community/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
}

export function followCreator(userId: string): Promise<{ status: string }> {
  return req("/api/community/follows", json({ userId }));
}

export function unfollowCreator(userId: string): Promise<{ ok: boolean }> {
  return req(`/api/community/follows?userId=${encodeURIComponent(userId)}`, { method: "DELETE" });
}

export function respondFollow(followId: string, action: "accept" | "reject"): Promise<{ ok: boolean; status: string }> {
  return req("/api/community/follows/respond", json({ followId, action }));
}

export interface FollowListEntry extends Creator {
  followStatus: string | null;
}

export function fetchFollows(
  username: string,
  kind: "followers" | "following",
  opts: { limit?: number; offset?: number } = {}
): Promise<{ creators: FollowListEntry[]; total: number }> {
  const params = new URLSearchParams({ username, kind });
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.offset) params.set("offset", String(opts.offset));
  return req(`/api/community/follows?${params.toString()}`);
}

export interface FollowRequestItem {
  followId: string;
  createdAt: string;
  creator: Creator;
}

export function fetchPendingFollowRequests(username: string): Promise<{ requests: FollowRequestItem[] }> {
  return req(`/api/community/follows?username=${encodeURIComponent(username)}&pending=1`);
}

/* ------------------------------------------------ discovery + feeds */

export function fetchCreators(q = "", category = ""): Promise<{ creators: Array<Creator & { followerCount: number }> }> {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  const qs = params.toString();
  return req(`/api/community/creators${qs ? `?${qs}` : ""}`);
}

export function fetchFeed(opts: {
  mode: "following" | "explore";
  q?: string;
  category?: string;
  sort?: "newest" | "useful";
  offset?: number;
  limit?: number;
}): Promise<{ posts: Post[]; mode: string }> {
  const params = new URLSearchParams({ mode: opts.mode });
  if (opts.q) params.set("q", opts.q);
  if (opts.category) params.set("category", opts.category);
  if (opts.sort) params.set("sort", opts.sort);
  if (opts.offset) params.set("offset", String(opts.offset));
  if (opts.limit) params.set("limit", String(opts.limit));
  return req(`/api/community/feed?${params.toString()}`);
}

/* ------------------------------------------------ posts + assets */

export interface PostPayload {
  type: string;
  title: string;
  body?: string | null;
  category?: string | null;
  visibility?: string | null;
  externalUrl?: string | null;
  status?: "draft" | "published";
  workflowConfig?: { steps: unknown[] } | null;
}

export function createPost(payload: PostPayload): Promise<{ post: Post }> {
  return req("/api/community/posts", json(payload));
}

export function fetchMyPosts(offset = 0): Promise<{ posts: Post[] }> {
  return req(`/api/community/posts?mine=1&offset=${offset}`);
}

export function fetchPost(id: string): Promise<{ post: Post; assets: PostAsset[] }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}`);
}

export function updatePost(id: string, payload: Partial<PostPayload>): Promise<{ post: Post }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function deletePost(id: string): Promise<{ ok: boolean }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function uploadPostAsset(postId: string, file: File): Promise<void> {
  const form = new FormData();
  form.set("file", file);
  await req(`/api/community/posts/${encodeURIComponent(postId)}/assets`, { method: "POST", body: form });
}

export function deletePostAsset(postId: string, assetId: string): Promise<{ ok: boolean }> {
  return req(`/api/community/posts/${encodeURIComponent(postId)}/assets?assetId=${encodeURIComponent(assetId)}`, { method: "DELETE" });
}

export function fetchAssetDownloadUrl(assetId: string): Promise<{ url: string; filename: string }> {
  return req(`/api/community/assets/${encodeURIComponent(assetId)}/download`);
}

/* ------------------------------------------------ likes + bookmarks */

export function likePost(id: string): Promise<{ liked: boolean; likeCount: number }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}/like`, json({}));
}

export function unlikePost(id: string): Promise<{ liked: boolean; likeCount: number }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}/like`, { method: "DELETE" });
}

export function bookmarkPost(id: string): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}/bookmark`, json({}));
}

export function unbookmarkPost(id: string): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  return req(`/api/community/posts/${encodeURIComponent(id)}/bookmark`, { method: "DELETE" });
}

export function fetchBookmarks(offset = 0): Promise<{ posts: Post[] }> {
  return req(`/api/community/bookmarks?offset=${offset}`);
}

/* ------------------------------------------------ collections */

export function fetchCollections(username?: string): Promise<{ collections: Collection[] }> {
  return req(`/api/community/collections${username ? `?username=${encodeURIComponent(username)}` : ""}`);
}

export function createCollection(input: { title: string; description?: string; isPublic?: boolean }): Promise<{ collection: Collection }> {
  return req("/api/community/collections", json(input));
}

export function fetchCollection(id: string): Promise<{ collection: Collection & { mine: boolean }; posts: Post[] }> {
  return req(`/api/community/collections/${encodeURIComponent(id)}`);
}

export function updateCollection(id: string, patch: { title?: string; description?: string; isPublic?: boolean }): Promise<{ ok: boolean }> {
  return req(`/api/community/collections/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export function deleteCollection(id: string): Promise<{ ok: boolean }> {
  return req(`/api/community/collections/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function addCollectionItem(collectionId: string, postId: string): Promise<{ ok: boolean }> {
  return req(`/api/community/collections/${encodeURIComponent(collectionId)}/items`, json({ postId }));
}

export function removeCollectionItem(collectionId: string, postId: string): Promise<{ ok: boolean }> {
  return req(`/api/community/collections/${encodeURIComponent(collectionId)}/items`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ postId }),
  });
}

/* ------------------------------------------------ report + verification */

export function reportCommunity(input: { reportedUserId: string; reason: string; ref?: string }): Promise<{ ok: boolean; message?: string }> {
  return req("/api/community/report", json(input));
}

export interface VerificationRequestView {
  id: string;
  displayName: string;
  category: string | null;
  reason: string;
  portfolioUrl: string | null;
  websiteUrl: string | null;
  socialLinks: string[];
  ownershipStatement: string | null;
  extraInfo: string | null;
  status: string;
  decisionReason: string | null;
  requestedInfoPrompt: string | null;
  reapplyAfter: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationState {
  requests: VerificationRequestView[];
  latest: VerificationRequestView | null;
  evidence: Array<{ id: string; kind: string; url: string | null; note: string | null; created_at: string }>;
  assessment: { missingEvidence: string[]; generatedAt: string } | null;
  badge: { status: string; approvedAt: string; revokedAt: string | null } | null;
  reapplyEligible: boolean;
}

export function fetchMyVerification(): Promise<VerificationState> {
  return req("/api/community/verification");
}

export function submitVerification(input: {
  displayName: string;
  category?: string;
  reason: string;
  portfolioUrl?: string;
  websiteUrl?: string;
  socialLinks?: string[];
  ownershipStatement?: string;
  extraInfo?: string;
}): Promise<{ request: VerificationRequestView }> {
  return req("/api/community/verification", json(input));
}

export function addVerificationEvidence(
  requestId: string,
  input: { kind: "link" | "statement"; url?: string; note?: string }
): Promise<{ ok: boolean; status: string }> {
  return req(`/api/community/verification/${encodeURIComponent(requestId)}/evidence`, json(input));
}

export function withdrawVerification(requestId: string): Promise<{ ok: boolean; status: string }> {
  return req(`/api/community/verification/${encodeURIComponent(requestId)}/withdraw`, json({}));
}
