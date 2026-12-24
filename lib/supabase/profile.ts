import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import type { Profile } from "./types";

/** Two-letter avatar initials from a display name (pure). */
export function initialsFor(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "FF";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? "" : "";
  return (first + last).toUpperCase() || "FF";
}

export function defaultDisplayName(user: User): string {
  const meta = user.user_metadata as { display_name?: unknown } | undefined;
  if (typeof meta?.display_name === "string" && meta.display_name.trim())
    return meta.display_name.trim();
  return user.email ? user.email.split("@")[0] : "FileFlow user";
}

/** Fetch the user's profile; create it on first sight (covers accounts
 *  created before the DB trigger existed). Returns null on failure. */
export async function fetchOrCreateProfile(
  client: SupabaseClient,
  user: User
): Promise<Profile | null> {
  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (data) return data as Profile;
  if (error && error.code !== "PGRST116") {
    /* RLS or network issue — don't block the session */
  }
  const { data: created } = await client
    .from("profiles")
    .insert({ id: user.id, display_name: defaultDisplayName(user) })
    .select("*")
    .maybeSingle();
  return (created as Profile) ?? null;
}

export async function updateDisplayName(
  client: SupabaseClient,
  userId: string,
  displayName: string
): Promise<void> {
  const { error } = await client
    .from("profiles")
    .update({ display_name: displayName.trim(), updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) throw error;
}
