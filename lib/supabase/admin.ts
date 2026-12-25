import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

/**
 * SERVER-ONLY privileged Supabase client (service-role key).
 * Bypasses RLS — used exclusively by payment webhook/verify/usage routes
 * after server-side verification. The key comes from
 * SUPABASE_SERVICE_ROLE_KEY (Vercel env / local .env.local) and must
 * NEVER be prefixed NEXT_PUBLIC_ or imported by client code.
 * Returns null when not configured (payments then stay disabled).
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
