/**
 * Server-only chat/share authorization helpers. A conversation or share
 * is allowed only between users with an ACCEPTED friendship and no block
 * in either direction — enforced here (service role) on every route.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { findFriendship, isBlockedBetween } from "./friends";

export async function assertAcceptedFriends(
  admin: SupabaseClient,
  a: string,
  b: string
): Promise<boolean> {
  if (a === b) return false;
  if (await isBlockedBetween(admin, a, b)) return false;
  const row = await findFriendship(admin, a, b);
  return row?.status === "accepted";
}

export function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export async function getOrCreateConversation(
  admin: SupabaseClient,
  a: string,
  b: string
): Promise<{ id: string } | null> {
  const [ua, ub] = canonicalPair(a, b);
  const { data: existing } = await admin
    .from("conversations")
    .select("id")
    .eq("user_a", ua)
    .eq("user_b", ub)
    .maybeSingle();
  if (existing) return existing as { id: string };
  const { data, error } = await admin
    .from("conversations")
    .insert({ user_a: ua, user_b: ub })
    .select("id")
    .maybeSingle();
  if (error || !data) {
    // Race with a concurrent create: re-read.
    const { data: raced } = await admin
      .from("conversations")
      .select("id")
      .eq("user_a", ua)
      .eq("user_b", ub)
      .maybeSingle();
    return (raced as { id: string } | null) ?? null;
  }
  return data as { id: string };
}

export async function findConversation(admin: SupabaseClient, a: string, b: string) {
  const [ua, ub] = canonicalPair(a, b);
  const { data } = await admin
    .from("conversations")
    .select("id, user_a, user_b, created_at")
    .eq("user_a", ua)
    .eq("user_b", ub)
    .maybeSingle();
  return data as { id: string; user_a: string; user_b: string; created_at: string } | null;
}

/** Configurable sharing limits (uniform for all signed-in users — no new
 *  tiered entitlements are introduced by this phase). */
export function shareLimits() {
  const num = (v: string | undefined, fallback: number, min: number, max: number) => {
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
  };
  return {
    maxFileBytes: num(process.env.SHARE_MAX_FILE_BYTES, 25 * 1024 * 1024, 1024 * 1024, 100 * 1024 * 1024),
    quotaBytes: num(process.env.SHARE_QUOTA_BYTES, 200 * 1024 * 1024, 10 * 1024 * 1024, 1024 * 1024 * 1024),
  };
}

export const SHARE_MIME_ALLOWLIST = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "");
  return (cleaned || "file").slice(0, 200);
}
