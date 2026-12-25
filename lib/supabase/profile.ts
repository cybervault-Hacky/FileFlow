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
 *  created before the DB trigger existed). Returns null when the profile
 *  could not be loaded OR created, so callers can surface an honest
 *  error + retry instead of silently falling back to guessed data.
 *  A failed select is NOT masked by an insert attempt: only a clean
 *  "no row yet" result triggers the create. */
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
    /* Real fetch failure (network/RLS/5xx) — report it via null rather
       than guessing. The session itself is unaffected. */
    return null;
  }
  const { data: created, error: insertError } = await client
    .from("profiles")
    .insert({ id: user.id, display_name: defaultDisplayName(user) })
    .select("*")
    .maybeSingle();
  if (insertError || !created) return null;
  return created as Profile;
}

export async function updateDisplayName(
  client: SupabaseClient,
  userId: string,
  displayName: string
): Promise<void> {
  const trimmed = displayName.trim();
  if (!trimmed) throw new Error("Please enter a display name.");
  if (trimmed.length > 80) throw new Error("Display names can be at most 80 characters.");
  /* Upsert (not a bare update): a plain UPDATE against a missing profile
     row silently affects 0 rows in PostgREST — no error, nothing saved,
     and the next profile load would resurrect the old/default name.
     Upserting the owner's own row is permitted by the existing insert +
     update RLS policies, and selecting the row back verifies the write. */
  const { data, error } = await client
    .from("profiles")
    .upsert(
      { id: userId, display_name: trimmed, updated_at: new Date().toISOString() },
      { onConflict: "id" }
    )
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("We couldn’t save your display name. Please try again.");
}
