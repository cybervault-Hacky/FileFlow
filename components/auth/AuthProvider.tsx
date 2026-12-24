"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { fetchOrCreateProfile } from "@/lib/supabase/profile";
import type { Profile } from "@/lib/supabase/types";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  configured: boolean;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    displayName: string
  ) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  configured: isSupabaseConfigured,
  loading: true,
  signIn: async () => ({ error: "Authentication isn’t configured." }),
  signUp: async () => ({ error: "Authentication isn’t configured.", needsConfirmation: false }),
  signOut: async () => undefined,
  requestPasswordReset: async () => ({ error: "Authentication isn’t configured." }),
  updatePassword: async () => ({ error: "Authentication isn’t configured." }),
  refreshProfile: async () => undefined,
});

export const useAuth = () => useContext(AuthContext);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const profileForUser = useRef<string | null>(null);

  const loadProfile = useCallback(async (u: User) => {
    const client = getSupabaseBrowserClient();
    if (!client) return;
    if (profileForUser.current === u.id) return;
    profileForUser.current = u.id;
    const p = await fetchOrCreateProfile(client, u);
    setProfile(p);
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

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured." };
    const { error } = await client.auth.signInWithPassword({ email, password });
    return { error: error ? error.message : null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const client = getSupabaseBrowserClient();
    if (!client) return { error: "Authentication isn’t configured.", needsConfirmation: false };
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName.trim() || undefined },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    if (error) return { error: error.message, needsConfirmation: false };
    return { error: null, needsConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (client) await client.auth.signOut();
    profileForUser.current = null;
    setProfile(null);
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
        configured: isSupabaseConfigured,
        loading,
        signIn,
        signUp,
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
