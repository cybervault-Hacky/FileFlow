"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchUsageStatus } from "@/lib/usage/client";
import type { IdentityTier } from "@/lib/membership/tiers";

export interface MembershipState {
  tier: IdentityTier;
  /** "test" | "live" when a paid entitlement backs the identity. */
  mode: "test" | "live" | null;
  periodEnd: string | null;
  /** False until the first server answer lands (initial render = Free). */
  ready: boolean;
}

const FREE_STATE: MembershipState = { tier: "free", mode: null, periodEnd: null, ready: false };

let cache: MembershipState | null = null;
let inflight: Promise<MembershipState> | null = null;
const listeners = new Set<(s: MembershipState) => void>();

function notify() {
  if (cache) listeners.forEach((fn) => fn(cache!));
}

/** Re-read entitlement from the server (e.g. after checkout). */
export function refreshMembership(): void {
  cache = null;
  inflight = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("ff:membership-refresh"));
  }
}

async function loadMembership(userId: string): Promise<MembershipState> {
  const status = await fetchUsageStatus();
  const next: MembershipState = status
    ? {
        tier: status.identityTier ?? "free",
        mode: status.subscriptionMode,
        periodEnd: status.periodEnd,
        ready: true,
      }
    : { tier: "free", mode: null, periodEnd: null, ready: true };
  void userId;
  cache = next;
  inflight = null;
  notify();
  return next;
}

/**
 * Current membership identity from SERVER-verified entitlement state
 * (GET /api/usage → plan_entitlements row via the processor-maintained
 * table). Never from localStorage or client claims. Guests and API
 * failures resolve to Free (no effects) — fail-safe, never fake Pro.
 * Module-cached so sidebar/dashboard/settings share one fetch; refresh
 * via refreshMembership() after checkout.
 */
export function useMembership(): MembershipState {
  const { user } = useAuth();
  const [state, setState] = useState<MembershipState>(cache ?? FREE_STATE);

  useEffect(() => {
    if (!user) {
      cache = null;
      setState({ tier: "free", mode: null, periodEnd: null, ready: true });
      return;
    }
    const onRefresh = () => {
      inflight = null;
      void (inflight = loadMembership(user.id)).then(setState);
    };
    listeners.add(setState);
    window.addEventListener("ff:membership-refresh", onRefresh);
    if (cache) {
      setState(cache);
    } else {
      inflight ??= loadMembership(user.id);
      void inflight.then(setState);
    }
    return () => {
      listeners.delete(setState);
      window.removeEventListener("ff:membership-refresh", onRefresh);
    };
  }, [user]);

  return state;
}
