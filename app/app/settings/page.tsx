"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Bell, Moon, Globe, ShieldCheck, ChevronRight, LogOut, ArrowRight } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { authInputStyle } from "@/components/auth/AuthShell";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { friendlyAuthError } from "@/lib/supabase/auth-errors";
import { initialsFor, updateDisplayName } from "@/lib/supabase/profile";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import AvatarPicker from "@/components/membership/AvatarPicker";
import CustomAvatarEditor from "@/components/settings/CustomAvatarEditor";
import AvatarFramePicker from "@/components/settings/AvatarFramePicker";
import ProfileCoverEditor from "@/components/settings/ProfileCoverEditor";
import PresenceStatusPicker from "@/components/settings/PresenceStatusPicker";
import SocialLinksEditor from "@/components/settings/SocialLinksEditor";
import MembershipBadge from "@/components/membership/MembershipBadge";
import { useMembership } from "@/components/membership/useMembership";
import RedeemSection from "@/components/settings/RedeemSection";
import DashboardWorkspacePreferences from "@/components/settings/DashboardWorkspacePreferences";
import KeyboardShortcutsEditor from "@/components/settings/KeyboardShortcutsEditor";
import OnboardingUsageSection from "@/components/settings/OnboardingUsageSection";
import { MOTION_PREF_EVENT, MOTION_PREF_KEY } from "@/components/animations/MotionPreference";

const PREFS = [
  { icon: Bell, title: "Task notifications", text: "Saved on this device. FileFlow doesn’t send notification emails or in-app alerts yet.", key: "notif" },
  { icon: Moon, title: "Reduce motion", text: "Reduces animation across FileFlow on this device.", key: "motion" },
  { icon: Globe, title: "Language & region", text: "English (India) · INR pricing.", key: "lang" },
  { icon: ShieldCheck, title: "Privacy", text: "Files are processed in your browser and never uploaded. History stores filenames and sizes only.", key: "priv" },
];

const PREFS_KEY = "fileflow:prefs";
const cardStyle: React.CSSProperties = {
  marginTop: 22,
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 24,
  padding: 26,
};
const sectionTitle: React.CSSProperties = {
  fontSize: 16.5,
  fontWeight: 700,
  letterSpacing: "-0.015em",
  marginBottom: 6,
};
const sectionText: React.CSSProperties = {
  fontSize: 13.5,
  color: "var(--muted)",
  lineHeight: 1.6,
  marginBottom: 16,
};

export default function SettingsPage() {
  const { user, profile, profileLoading, profileError, configured, loading, signOut, updatePassword, refreshProfile } = useAuth();
  const membership = useMembership();
  const router = useRouter();

  const [on, setOn] = useState<Record<string, boolean>>({ notif: true, motion: false });
  const [name, setName] = useState("");
  const [localAvatarId, setLocalAvatarId] = useState<string | null>(null);
  const avatarId = localAvatarId ?? profile?.avatar_id ?? "free-default";
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  /* Profile-form seeding guards: seed from the saved profile exactly once
     per signed-in user, and never overwrite text the user is typing when
     a late/async profile load lands. */
  const seededForUser = useRef<string | null>(null);
  const nameEdited = useRef(false);

  const displayName =
    profile?.display_name?.trim() || user?.email?.split("@")[0] || null;

  /* device-local preferences */
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Record<string, boolean>;
        setOn((s) => ({ ...s, ...saved }));
      }
    } catch {
      /* storage unavailable */
    }
  }, []);

  const togglePref = (key: string) => {
    setOn((s) => {
      const next = { ...s, [key]: !s[key] };
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
        if (key === "motion") {
          window.localStorage.setItem(MOTION_PREF_KEY, next.motion ? "1" : "0");
          window.dispatchEvent(new Event(MOTION_PREF_EVENT));
        }
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  };

  /* Seed the profile form from the saved profile — once per user, and
     never over text the user has typed. While the profile is loading or
     failed we deliberately leave the field untouched (no email-prefix
     guess presented as the saved name); the error state below offers a
     retry, and saving still works because updateDisplayName upserts. */
  useEffect(() => {
    if (!user) return;
    if (nameEdited.current) return;
    if (profile?.display_name) {
      if (seededForUser.current !== user.id) {
        setName(profile.display_name);
        seededForUser.current = user.id;
      }
    } else if (profile && seededForUser.current !== user.id) {
      /* Profile loaded but has no name yet — the email prefix is the same
         fallback the sidebar shows, so seed it as an editable starting point. */
      setName(user.email?.split("@")[0] ?? "");
      seededForUser.current = user.id;
    }
  }, [profile, user]);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    setNameBusy(true);
    setNameMsg(null);
    setNameErr(null);
    try {
      const trimmed = name.trim();
      await updateDisplayName(client, user.id, trimmed);
      nameEdited.current = false;
      seededForUser.current = user.id;
      setName(trimmed);
      await refreshProfile();
      setNameMsg("Display name updated.");
    } catch (err) {
      setNameErr(friendlyAuthError(err));
    } finally {
      setNameBusy(false);
    }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwBusy(true);
    setPwMsg(null);
    setPwErr(null);
    if (pw.length < 6) {
      setPwBusy(false);
      return setPwErr("Use a password of at least 6 characters.");
    }
    if (pw !== pwConfirm) {
      setPwBusy(false);
      return setPwErr("Those passwords don’t match.");
    }
    const { error } = await updatePassword(pw);
    setPwBusy(false);
    if (error) return setPwErr(friendlyAuthError(error));
    setPw("");
    setPwConfirm("");
    setPwMsg("Password changed. Use it next time you sign in.");
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace("/login");
  };

  const memberSince = (profile?.created_at || user?.created_at)
    ? new Date(profile?.created_at || user!.created_at).toLocaleDateString(undefined, {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <main style={{ padding: "clamp(22px,3.5vw,44px)", maxWidth: 860, marginInline: "auto" }}>
      <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.33, 1, 0.68, 1] }}>
        <p className="eyebrow">Dashboard / Settings</p>
        <h1 className="font-display" style={{ fontSize: "clamp(30px,4vw,40px)", fontWeight: 730, letterSpacing: "-0.035em", marginTop: 14 }}>
          Settings
        </h1>
        <p style={{ fontSize: 15, color: "var(--muted)", marginTop: 8 }}>
          Your account, profile and password — plus preferences stored on this device.
        </p>
      </motion.div>

      {/* account */}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.12, ease: [0.33, 1, 0.68, 1] }}
        style={{ marginTop: 34, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, padding: 26, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}
      >
        <MembershipAvatar tier={membership.tier} initials={initialsFor(displayName)} size={62} fontSize={19} avatarId={avatarId} avatarUrl={profile?.avatar_url} frameId={profile?.frame_id} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", minWidth: 0 }}>
            <p className="font-display" style={{ fontSize: 19, fontWeight: 700, minWidth: 0, overflowWrap: "anywhere" }}>
              {!configured ? "Guest" : loading ? "Loading…" : user ? displayName ?? "FileFlow user" : "You’re signed out"}
            </p>
            <MembershipBadge tier={membership.tier} size="md" />
          </div>
          <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 3 }}>
            {!configured
              ? "Sign-in isn’t configured — the tools still work without an account."
              : loading
                ? "Checking your session…"
                : user
                  ? profileLoading && !profile
                    ? "Loading your profile…"
                    : user.email
                  : "Sign in to sync your processing history."}
          </p>
        </div>
        {configured && user ? (
          <span style={{ fontSize: 12, fontWeight: 650, background: "#e6f6ef", color: "#0b7a52", padding: "6px 12px", borderRadius: 999 }}>
            Signed in
          </span>
        ) : configured && !loading ? (
          <Link href="/login?next=/app/settings" className="btn btn-dark" style={{ padding: "11px 18px", fontSize: 13.5 }}>
            Sign in
          </Link>
        ) : !configured ? (
          <span style={{ fontSize: 12, fontWeight: 650, background: "#fdf3e0", color: "#9a6a0a", padding: "6px 12px", borderRadius: 999 }}>
            Not configured
          </span>
        ) : null}
      </motion.div>

      {configured && user && (
        <>
          {/* profile */}
          <motion.form
            id="profile"
            onSubmit={saveName}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.18, ease: [0.33, 1, 0.68, 1] }}
            style={{ ...cardStyle, scrollMarginTop: 90 }}
          >
            <h2 style={sectionTitle}>Profile</h2>
            <p style={sectionText}>This name appears in your dashboard sidebar. It never affects your files.</p>
            {profileLoading && (
              <p role="status" style={{ marginBottom: 16, fontSize: 13.5, color: "var(--muted)", fontWeight: 600 }}>
                Loading your profile…
              </p>
            )}
            {profileError && !profileLoading && (
              <div
                role="alert"
                style={{ marginBottom: 16, fontSize: 13.5, lineHeight: 1.6, color: "#7a4a00", background: "#fdf3e0", borderRadius: 12, padding: "12px 15px", display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}
              >
                <span style={{ flex: 1, minWidth: 220 }}>
                  We couldn’t load your saved profile, so the name below may be out of date. You can retry, or type a name and save — saving works even while loading is unavailable.
                </span>
                <button
                  type="button"
                  onClick={() => void refreshProfile()}
                  style={{ fontWeight: 700, background: "#fff", border: "1px solid #e5cf9e", color: "#7a4a00", padding: "7px 14px", borderRadius: 999, fontSize: 13 }}
                >
                  Retry
                </button>
              </div>
            )}
            <label htmlFor="settings-name" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
              Display name
            </label>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <input
                id="settings-name"
                type="text"
                value={name}
                disabled={profileLoading}
                placeholder={profileError ? "Type a display name, then save" : undefined}
                onChange={(e) => {
                  nameEdited.current = true;
                  setName(e.target.value);
                }}
                maxLength={80}
                style={{ ...authInputStyle, flex: "1 1 240px", width: "auto", opacity: profileLoading ? 0.65 : 1 }}
              />
              <button type="submit" disabled={nameBusy || profileLoading || !name.trim()} className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14, opacity: nameBusy || profileLoading ? 0.7 : 1 }}>
                {nameBusy ? "Saving…" : "Save"}
              </button>
            </div>
            {nameMsg && <p role="status" style={{ marginTop: 12, fontSize: 13.5, color: "#0b6e4c", fontWeight: 600 }}>{nameMsg}</p>}
            {nameErr && <p role="alert" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>{nameErr}</p>}

            <PresenceStatusPicker
              onUpdated={() => {
                void refreshProfile();
              }}
            />

            <CustomAvatarEditor
              tier={membership.tier}
              initials={initialsFor(displayName)}
              currentAvatarId={avatarId}
              currentAvatarUrl={profile?.avatar_url ?? null}
              onSaved={() => {
                void refreshProfile();
              }}
            />

            <AvatarFramePicker
              tier={membership.tier}
              initials={initialsFor(displayName)}
              avatarId={avatarId}
              avatarUrl={profile?.avatar_url ?? null}
              currentFrameId={profile?.frame_id ?? "frame-none"}
              onSaved={() => {
                void refreshProfile();
              }}
            />

            <AvatarPicker
              tier={membership.tier}
              initials={initialsFor(displayName)}
              currentId={avatarId}
              onSaved={(id) => { setLocalAvatarId(id); void refreshProfile(); }}
            />

            <ProfileCoverEditor
              tier={membership.tier}
              currentCoverUrl={profile?.cover_url ?? null}
              currentCoverPreset={profile?.cover_preset ?? "midnight"}
              onSaved={() => {
                void refreshProfile();
              }}
            />

            <SocialLinksEditor
              initialBio={profile?.bio}
              initialWebsiteUrl={profile?.website_url}
              initialGithubUrl={profile?.github_url}
              initialPortfolioUrl={profile?.portfolio_url}
              initialTwitterUrl={profile?.twitter_url}
              initialLinkedinUrl={profile?.linkedin_url}
              onSaved={() => {
                void refreshProfile();
              }}
            />
          </motion.form>

          {/* security */}
          <motion.form
            onSubmit={savePassword}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.24, ease: [0.33, 1, 0.68, 1] }}
            style={cardStyle}
          >
            <h2 style={sectionTitle}>Password</h2>
            <p style={{ ...sectionText, overflowWrap: "anywhere" }}>
              Change the password for {user.email}.{" "}
              <Link href="/forgot-password" style={{ color: "var(--blue)", fontWeight: 600 }}>
                Forgot it? Request a reset link
              </Link>
            </p>
            <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,220px),1fr))" }}>
              <div>
                <label htmlFor="settings-pw" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                  New password
                </label>
                <input
                  id="settings-pw"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  style={authInputStyle}
                />
              </div>
              <div>
                <label htmlFor="settings-pw-confirm" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                  Confirm new password
                </label>
                <input
                  id="settings-pw-confirm"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Repeat it"
                  value={pwConfirm}
                  onChange={(e) => setPwConfirm(e.target.value)}
                  style={authInputStyle}
                />
              </div>
            </div>
            {pwMsg && <p role="status" style={{ marginTop: 12, fontSize: 13.5, color: "#0b6e4c", fontWeight: 600 }}>{pwMsg}</p>}
            {pwErr && <p role="alert" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>{pwErr}</p>}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 16, flexWrap: "wrap", gap: 10 }}>
              <button type="submit" disabled={pwBusy} className="btn btn-dark" style={{ padding: "12px 20px", fontSize: 14, opacity: pwBusy ? 0.7 : 1 }}>
                {pwBusy ? "Updating…" : "Change password"}
              </button>
              <Link
                href="/app/security"
                className="btn btn-secondary"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, textDecoration: "none", padding: "11px 16px" }}
              >
                <ShieldCheck size={15} /> Account Security Center <ArrowRight size={13} />
              </Link>
            </div>
          </motion.form>

          <RedeemSection />

          <DashboardWorkspacePreferences />

          <OnboardingUsageSection />

          <KeyboardShortcutsEditor />

          {/* account info */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.3, ease: [0.33, 1, 0.68, 1] }}
            style={cardStyle}
          >
            <h2 style={sectionTitle}>Account</h2>
            <p style={sectionText}>Deleting your account isn’t available here yet — sign out anytime from here or the sidebar.</p>
            <dl style={{ display: "grid", gap: 12, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                <dt style={{ color: "var(--muted)", fontWeight: 600 }}>Email</dt>
                <dd style={{ fontWeight: 620, overflowWrap: "anywhere", minWidth: 0, textAlign: "right" }}>{user.email}</dd>
              </div>
              {memberSince && (
                <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                  <dt style={{ color: "var(--muted)", fontWeight: 600 }}>Member since</dt>
                  <dd style={{ fontWeight: 620 }}>{memberSince}</dd>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
                <dt style={{ color: "var(--muted)", fontWeight: 600 }}>User ID</dt>
                <dd style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5, color: "var(--ink-2)", overflowWrap: "anywhere", minWidth: 0, textAlign: "right" }}>{user.id}</dd>
              </div>
            </dl>
            <button onClick={handleSignOut} className="btn btn-ghost" style={{ marginTop: 18, padding: "11px 18px", fontSize: 14 }}>
              <LogOut size={15} /> Sign out
            </button>
          </motion.div>
        </>
      )}

      {/* Narrow screens: tighter preference rows so the text column keeps a comfortable measure. */}
      <style>{`@media (max-width: 560px) { .settings-pref-row { padding: 18px 18px !important; gap: 12px !important; } }`}</style>

      {/* preferences (this device) */}
      <div id="notifications" style={{ marginTop: 22, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 24, overflow: "hidden", scrollMarginTop: 90 }}>
        {PREFS.map((p, i) => {
          const Icon = p.icon;
          const isToggle = p.key === "notif" || p.key === "motion";
          return (
            <motion.div
              key={p.key}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.18 + i * 0.07 }}
              className="settings-pref-row"
              style={{ display: "flex", gap: 16, alignItems: "center", padding: "22px 26px", borderTop: i ? "1px solid var(--line)" : "none" }}
            >
              <span style={{ width: 44, height: 44, borderRadius: 14, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--blue)", flexShrink: 0 }}>
                <Icon size={20} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 15.5, fontWeight: 650 }}>{p.title}</p>
                <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "var(--muted)", marginTop: 3 }}>{p.text}</p>
              </div>
              {isToggle ? (
                <button
                  role="switch"
                  aria-checked={!!on[p.key]}
                  aria-label={p.title}
                  onClick={() => togglePref(p.key)}
                  style={{
                    width: 52,
                    height: 30,
                    borderRadius: 999,
                    background: on[p.key] ? "var(--blue)" : "var(--line-2)",
                    position: "relative",
                    flexShrink: 0,
                    transition: "background .3s",
                  }}
                >
                  <motion.span
                    animate={{ x: on[p.key] ? 23 : 3 }}
                    transition={{ type: "spring", stiffness: 500, damping: 32 }}
                    style={{ position: "absolute", top: 3, left: 0, width: 24, height: 24, borderRadius: 999, background: "#fff", boxShadow: "0 2px 6px rgba(0,0,0,.2)" }}
                  />
                </button>
              ) : (
                <ChevronRight size={18} style={{ color: "var(--faint)", flexShrink: 0 }} />
              )}
            </motion.div>
          );
        })}
      </div>
    </main>
  );
}
