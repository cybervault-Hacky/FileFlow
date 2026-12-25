"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { fetchOrCreateProfile } from "@/lib/supabase/profile";
import { postLoginPath } from "@/lib/supabase/routes";
import type { Profile } from "@/lib/supabase/types";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  /** True while this user's profile row is being fetched/created. */
  profileLoading: boolean;
  /** True when the profile row could not be loaded (network/RLS/5xx), so
   *  screens can show an honest error + retry instead of guessed data. */
  profileError: boolean;
  configured: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    displayName: string,
    redirectNext?: string | null,
    referralCode?: string | null
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signInWithGoogle: (next?: string | null) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  profileLoading: false,
  profileError: false,
  configured: isSupabaseConfigured,
  loading: true,
  signIn: async () => ({ error: "Authentication isn’t configured." }),
  signUp: async () => ({ error: "Authentication isn’t configured.", needsConfirmation: false }),
  signInWithGoogle: async () => ({ error: "Authentication isn’t configured." }),
  signOut: async () => undefined,
  requestPasswordReset: async () => ({ error: "Authentication isn’t configured." }),
  updatePassword: async () => ({ error: "Authentication isn’t configured." }),
  refreshProfile: async () => undefined,
});

export const useAuth = () => useContext(AuthContext);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [loading, setLoading] = useState(true);
  const profileForUser = useRef<string | null>(null);

  const loadProfile = useCallback(async (u: User) => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    if (profileForUser.current === u.id) return;
    profileForUser.current = u.id;
    setProfileLoading(true);
    setProfileError(false);
    const p = await fetchOrCreateProfile(client, u);
    /* Ignore stale results if the user signed out / switched meanwhile. */
    if (profileForUser.current !== u.id) return;
    setProfileLoading(false);
    if (p) {
      setProfile(p);
    } else {
      /* Load failed — surface it. Callers fall back to the email-derived
         name for display, but must not present it as the saved profile. */
      setProfile(null);
      setProfileError(true);
    }
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setLoading(false);
      return;
    }
    let mounted = true;
    client.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const u = data.session?.user ?? null;
      setUser(u);
      setLoading(false);
      if (u) void loadProfile(u);
    }).catch(() => { if (mounted) setLoading(false); });

    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      setLoading(false);
      if (u) void loadProfile(u);
      else {
        profileForUser.current = null;
        setProfile(null);
        setProfileLoading(false);
        setProfileError(false);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    profileForUser.current = null;
    if (user) await loadProfile(user);
  }, [user, loadProfile]);

  /* Referral attribution: once per signed-in user, send the code captured
     at signup (user metadata, or localStorage for OAuth flows where the
     code never reached Supabase metadata) to the server, which validates
     it. Failures are silent — attribution is best-effort at this layer and
     the server stays authoritative (idempotent, self-referral rejected). */
  const attributedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!user || !profile || attributedFor.current === user.id) return;
    const metaCode = (user.user_metadata as { referral_code?: unknown } | undefined)?.referral_code;
    let stored: string | null = null;
    try { stored = window.localStorage.getItem("ff:referral_code"); } catch { stored = null; }
    const code = (typeof metaCode === "string" && metaCode.trim()) || stored;
    if (!code) return;
    attributedFor.current = user.id;
    void fetch("/api/referrals/attribute", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    }).catch(() => null);
  }, [user, profile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured." };
    const { error } = await client.auth.signInWithPassword({ email, password });
    return { error: error ? error.message : null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string, redirectNext?: string | null, referralCode?: string | null) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured.", needsConfirmation: false };
    const dest = postLoginPath(redirectNext);
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: displayName.trim() || undefined,
          referral_code: referralCode?.trim() ? referralCode.trim().toUpperCase() : undefined,
        },
        emailRedirectTo: `${window.location.origin}/login${dest !== "/app" ? `?next=${encodeURIComponent(dest)}` : ""}`,
      },
    });
    if (error) return { error: error.message, needsConfirmation: false };
    return { error: null, needsConfirmation: !data.session };
  }, []);

  /** Google OAuth via Supabase. Redirects the browser to Google; on return,
   *  /auth/callback exchanges the PKCE code for a session and forwards the
   *  user to their intended destination. If the Google provider hasn't
   *  been enabled in Supabase → Authentication → Providers, Supabase
   *  returns an error here and the caller shows it inline. */
  const signInWithGoogle = useCallback(async (next?: string | null) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured." };
    const dest = postLoginPath(next);
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(dest)}`,
        queryParams: { access_type: "offline", prompt: "consent" },
      },
    });
    return { error: error ? error.message : null };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (client) await client.auth.signOut();
    profileForUser.current = null;
    setProfile(null);
    setProfileLoading(false);
    setProfileError(false);
    setUser(null);
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured." };
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error: error ? error.message : null };
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured." };
    const { error } = await client.auth.updateUser({ password });
    return { error: error ? error.message : null };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        profileLoading,
        profileError,
        configured: isSupabaseConfigured,
        loading,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
        requestPasswordReset,
        updatePassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
