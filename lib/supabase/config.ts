/** Supabase environment configuration.
 *  NEXT_PUBLIC_* values are safe to expose in the browser by design (they are
 *  the project URL + publishable/anon key, protected by Row Level Security).
 *  The service-role key must NEVER appear here or in any client code.
 *  When the variables are absent the app runs in its previous mode:
 *  public tools work, auth UI explains that sign-in isn't configured. */

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
