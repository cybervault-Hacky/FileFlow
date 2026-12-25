"use client";
import { useCallback } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchUsageStatus, recordUsage } from "@/lib/usage/client";

/**
 * Pre-flight usage gate for tool workspaces.
 * - Guests: always allowed (browser-local tools work without an account;
 *   server usage tracking needs a user id).
 * - Signed-in: asks the server; blocks only when the plan is exhausted.
 * - API unreachable/unconfigured: fails OPEN so a network or deployment
 *   hiccup can never break the tools. The server still rejects over-limit
 *   records, and the dashboard always shows the authoritative count.
 */
export function useUsageGate() {
  const { user } = useAuth();
  return useCallback(async (): Promise<boolean> => {
    if (!user) return true;
    const status = await fetchUsageStatus();
    if (!status) return true;
    return !status.exhausted;
  }, [user]);
}

/** Fire-and-forget usage recorder for completed operations (signed-in only). Never throws, never blocks results. */
export function useRecordUsage() {
  const { user } = useAuth();
  return useCallback(
    (toolType: string) => {
      if (!user) return;
      void recordUsage(toolType);
    },
    [user]
  );
}
