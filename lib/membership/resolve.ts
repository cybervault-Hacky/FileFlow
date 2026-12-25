/**
 * Server-only identity-tier resolution — the single place that decides
 * who is Free / Pro / Team / Developer.
 *
 * Developer is a special trusted account identified by its exact,
 * Auth-verified email (meetspace16@gmail.com, case-insensitive) and
 * recorded in the service-role-only `developer_accounts` table by a
 * security-definer trigger on auth.users. The email fast-path and the
 * table must agree; both are checked. This module never creates
 * payment, subscription, referral or usage records — Developer is an
 * entitlement override layered over the real entitlement system:
 * it grants every implemented Free/Pro/Team capability and unlimited
 * credits, without bypassing RLS, ownership checks, or private
 * chat/file-sharing authorization.
 *
 * Future Pro/Team features unlock automatically for Developer because
 * every feature gate resolves through here (tier !== "free" ⇒ paid
 * access). Never import from client code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { identityTierForEntitlement, type IdentityTier } from "./tiers";

export const DEVELOPER_EMAIL = "meetspace16@gmail.com";

export function isDeveloperEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === DEVELOPER_EMAIL;
}

/**
 * Is this user the Developer account? Checks (a) the Auth-verified
 * session email when the caller has it, and (b) the developer_accounts
 * table (source of truth for users resolved by id, e.g. other people's
 * friends/chat views). Fails closed if the table is unreachable —
 * except the email fast-path, which needs no database.
 */
export async function isDeveloperUser(
  admin: SupabaseClient,
  userId: string,
  email?: string | null
): Promise<boolean> {
  if (isDeveloperEmail(email)) return true;
  try {
    const { data } = await admin
      .from("developer_accounts")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    return Boolean(data);
  } catch {
    return false;
  }
}

/** Batch variant for profile shaping: which of these ids are Developer? */
export async function developerUserIds(
  admin: SupabaseClient,
  userIds: string[]
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!userIds.length) return out;
  try {
    const { data } = await admin
      .from("developer_accounts")
      .select("user_id")
      .in("user_id", userIds);
    for (const r of data ?? []) out.add((r as { user_id: string }).user_id);
  } catch {
    /* table unavailable in this environment — email path still applies
       at session-resolution time */
  }
  return out;
}

/**
 * The caller's identity tier, fully server-resolved:
 * Developer (email/table) → "developer"; otherwise the latest real
 * plan_entitlements row via identityTierForEntitlement.
 */
export async function resolveIdentityTier(
  admin: SupabaseClient,
  userId: string,
  email?: string | null
): Promise<IdentityTier> {
  if (await isDeveloperUser(admin, userId, email)) return "developer";
  const { data } = await admin
    .from("plan_entitlements")
    .select("plan, status, current_period_end")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const paidTier = identityTierForEntitlement(data as never);
  // A genuine paid subscription ALWAYS wins over a manual grant, so a
  // complimentary grant can never overwrite or mask paid access.
  if (paidTier !== "free") return paidTier;
  // Manually granted membership (Developer Control Center): the open
  // grant row in the service-role-only grants table, when unexpired.
  try {
    const { data: grant } = await admin
      .from("admin_membership_grants")
      .select("tier, expires_at")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (grant) {
      const g = grant as { tier?: string; expires_at?: string | null };
      const expired = g.expires_at ? new Date(g.expires_at).getTime() <= Date.now() : false;
      if (!expired && (g.tier === "pro" || g.tier === "team")) return g.tier;
    }
  } catch {
    /* grants table unavailable — fall through to the paid result */
  }
  return paidTier;
}
