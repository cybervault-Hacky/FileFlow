/**
 * Server-only social helpers: canonical pair ordering, block checks and
 * public-profile shaping (never exposes email addresses). Tier/avatar
 * data is resolved from server rows (entitlements, profiles) so other
 * people's membership identity is rendered from verified state.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { identityTierForEntitlement, type IdentityTier } from "@/lib/membership/tiers";
import { developerUserIds } from "@/lib/membership/resolve";

export function pairOf(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export async function isBlockedBetween(
  admin: SupabaseClient,
  a: string,
  b: string
): Promise<boolean> {
  const { data } = await admin
    .from("blocks")
    .select("blocker_id")
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`)
    .maybeSingle();
  return Boolean(data);
}

export interface PublicProfile {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarId: string;
  avatarUrl: string | null;
  identityTier: IdentityTier;
  online: boolean;
}

/** Shape public profiles for a set of user ids (presence = real heartbeat). */
export async function publicProfiles(
  admin: SupabaseClient,
  userIds: string[]
): Promise<Map<string, PublicProfile>> {
  const out = new Map<string, PublicProfile>();
  if (!userIds.length) return out;
  const onlineCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();

  const [{ data: profiles }, { data: entitlements }, { data: presence }, { data: grants }] = await Promise.all([
    admin.from("profiles").select("id, username, display_name, avatar_id, avatar_url").in("id", userIds),
    admin.from("plan_entitlements").select("user_id, plan, status, current_period_end").in("user_id", userIds),
    admin.from("user_presence").select("user_id, last_seen_at").in("user_id", userIds),
    admin.from("admin_membership_grants").select("user_id, tier, expires_at").in("user_id", userIds).is("revoked_at", null),
  ]);

  const tierByUser = new Map<string, IdentityTier>();
  for (const e of entitlements ?? []) {
    tierByUser.set(e.user_id as string, identityTierForEntitlement(e as never));
  }
  // Manual grants (Developer Control Center) fill in only where no paid
  // tier exists — paid always wins, mirroring resolveIdentityTier.
  for (const g of grants ?? []) {
    const row = g as { user_id: string; tier: string; expires_at: string | null };
    const current = tierByUser.get(row.user_id);
    if (current && current !== "free") continue;
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) continue;
    if (row.tier === "pro" || row.tier === "team") tierByUser.set(row.user_id, row.tier);
  }
  // Developer override (service-role table; never client-supplied).
  for (const devId of await developerUserIds(admin, userIds)) {
    tierByUser.set(devId, "developer");
  }
  const onlineByUser = new Set<string>();
  for (const p of presence ?? []) {
    if (String(p.last_seen_at) >= onlineCutoff) onlineByUser.add(p.user_id as string);
  }
  for (const p of profiles ?? []) {
    const id = p.id as string;
    out.set(id, {
      id,
      username: (p.username as string | null) ?? null,
      displayName: (p.display_name as string | null) ?? null,
      avatarId: (p.avatar_id as string | null) ?? "free-default",
      avatarUrl: (p.avatar_url as string | null) ?? null,
      identityTier: tierByUser.get(id) ?? "free",
      online: onlineByUser.has(id),
    });
  }
  return out;
}

export async function findFriendship(admin: SupabaseClient, a: string, b: string) {
  const [low, high] = pairOf(a, b);
  const { data } = await admin
    .from("friendships")
    .select("*")
    .eq("user_low", low)
    .eq("user_high", high)
    .maybeSingle();
  return data as
    | {
        id: string;
        user_low: string;
        user_high: string;
        requester_id: string;
        status: "pending" | "accepted";
      }
    | null;
}
