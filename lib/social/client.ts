/** Browser client for social APIs. Fail-soft: returns null on any error. */
import type { IdentityTier } from "@/lib/membership/tiers";

export interface SocialProfile {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarId: string;
  avatarUrl?: string | null;
  frameId?: string | null;
  identityTier: IdentityTier;
  online: boolean;
  presenceStatus?: "online" | "away" | "busy" | "dnd" | "offline";
  customStatus?: string | null;
}

export interface FriendsData {
  friends: SocialProfile[];
  incoming: SocialProfile[];
  outgoing: SocialProfile[];
  blocked: SocialProfile[];
}

export interface SocialCounts {
  pendingRequests: number;
  unreadMessages: number;
  unreadNotifications: number;
}

async function req<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(path, { credentials: "same-origin", ...init });
    const data = (await res.json().catch(() => null)) as T | null;
    return res.ok ? data : null;
  } catch {
    return null;
  }
}

function post(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export async function searchUsers(q: string): Promise<SocialProfile[]> {
  const data = await req<{ results: SocialProfile[] }>(`/api/friends/search?q=${encodeURIComponent(q)}`);
  return data?.results ?? [];
}

export async function fetchFriends(): Promise<FriendsData | null> {
  return req<FriendsData>("/api/friends");
}

export async function fetchSocialCounts(): Promise<SocialCounts | null> {
  return req<SocialCounts>("/api/social/counts");
}

export async function sendFriendRequest(toUserId: string): Promise<boolean> {
  return (await req("/api/friends/request", post({ toUserId }))) !== null;
}

export async function respondFriendRequest(fromUserId: string, action: "accept" | "decline"): Promise<boolean> {
  return (await req("/api/friends/respond", post({ fromUserId, action }))) !== null;
}

export async function cancelFriendRequest(toUserId: string): Promise<boolean> {
  return (await req("/api/friends/cancel", post({ toUserId }))) !== null;
}

export async function removeFriend(userId: string): Promise<boolean> {
  return (await req("/api/friends/remove", post({ userId }))) !== null;
}

export async function blockUser(userId: string): Promise<boolean> {
  return (await req("/api/friends/block", post({ userId }))) !== null;
}

export async function unblockUser(userId: string): Promise<boolean> {
  return (await req("/api/friends/unblock", post({ userId }))) !== null;
}

export async function reportUser(userId: string, reason?: string): Promise<boolean> {
  return (await req("/api/friends/report", post({ userId, reason }))) !== null;
}

export async function sendHeartbeat(): Promise<void> {
  await req("/api/presence/heartbeat", post({}));
}
