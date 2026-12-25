"use client";
import { useEffect } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { sendHeartbeat } from "@/lib/social/client";

/**
 * Genuine presence: while signed in and the app is open, stamp
 * last_seen_at every 45 seconds (and on tab visibility). Friends are
 * shown "online" only while their heartbeat is fresh — never faked.
 * Renders nothing.
 */
export default function PresenceHeartbeat() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const beat = () => { if (alive) void sendHeartbeat(); };
    beat();
    const id = window.setInterval(beat, 45_000);
    const onVis = () => { if (document.visibilityState === "visible") beat(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [user]);
  return null;
}
