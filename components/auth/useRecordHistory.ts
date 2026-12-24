"use client";
import { useCallback } from "react";
import { useAuth } from "./AuthProvider";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { recordProcessingHistory, type RecordMeta } from "@/lib/supabase/history";

/** Fire-and-forget history recorder for the tool workspaces.
 *  - Signed-out users: no-op (tools work exactly as before).
 *  - Signed-in users: metadata-only row is saved in the background.
 *  - Any failure is swallowed inside recordProcessingHistory, so a saved
 *    history row can never block or invalidate a completed download. */
export function useRecordHistory() {
  const { user } = useAuth();
  return useCallback(
    (meta: RecordMeta) => {
      if (!user) return;
      void recordProcessingHistory(getSupabaseBrowserClient(), user.id, meta);
    },
    [user]
  );
}
