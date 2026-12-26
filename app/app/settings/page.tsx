"use client";

import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  User,
  Lock,
  CreditCard,
  Sparkles,
  Sliders,
  AlertTriangle,
  ShieldCheck,
  Eye,
  EyeOff,
  LogOut,
  ArrowRight,
  ExternalLink,
  Check,
  RotateCcw,
  CalendarDays,
  Globe,
  Moon,
  Bell,
  Coins,
  Zap,
  CheckCircle2,
  AlertCircle,
  Trash2,
  ChevronRight,
  RefreshCw,
  BadgeCheck,
} from "lucide-react";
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
import CheckoutModal from "@/components/payments/CheckoutModal";
import { fetchCreditStatus, type CreditStatusInfo } from "@/lib/credits/client";
import { MOTION_PREF_EVENT, MOTION_PREF_KEY } from "@/components/animations/MotionPreference";

const PREFS = [
  { icon: Bell, title: "Task notifications", text: "Saved on this device. FileFlow doesn’t send notification emails or in-app alerts yet.", key: "notif" },
  { icon: Moon, title: "Reduce motion", text: "Reduces animation across FileFlow on this device.", key: "motion" },
  { icon: Globe, title: "Language & region", text: "English (India) · INR pricing.", key: "lang" },
  { icon: ShieldCheck, title: "Privacy", text: "Files are processed in your browser and never uploaded. History stores filenames and sizes only.", key: "priv" },
];

const PREFS_KEY = "fileflow:prefs";

const cardStyle: React.CSSProperties = {
  marginTop: 18,
  background: "var(--surface)",
  border: "1px solid var(--line)",
  borderRadius: 22,
  padding: "clamp(20px, 3vw, 26px)",
  boxShadow: "0 1px 3px rgba(17, 19, 24, .04)",
};

const sectionTitle: React.CSSProperties = {
  fontSize: 16.5,
  fontWeight: 700,
  letterSpacing: "-0.015em",
  marginBottom: 6,
  color: "var(--ink)",
};

const sectionText: React.CSSProperties = {
  fontSize: 13.5,
  color: "var(--muted)",
  lineHeight: 1.6,
  marginBottom: 16,
};

type SettingsTab = "profile" | "security" | "membership" | "credits" | "preferences" | "danger";

export default function SettingsPage() {
  const { user, profile, profileLoading, profileError, configured, loading, signOut, updatePassword, refreshProfile } = useAuth();
  const membership = useMembership();
  const router = useRouter();

  // Active navigation tab with URL hash synchronization
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [credits, setCredits] = useState<CreditStatusInfo | null>(null);

  // Form states
  const [on, setOn] = useState<Record<string, boolean>>({ notif: true, motion: false });
  const [name, setName] = useState("");
  const [localAvatarId, setLocalAvatarId] = useState<string | null>(null);
  const avatarId = localAvatarId ?? profile?.avatar_id ?? "free-default";
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState<string | null>(null);

  // Password change states
  const [pw, setPw] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [showPwConfirm, setShowPwConfirm] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const seededForUser = useRef<string | null>(null);
  const nameEdited = useRef(false);

  const displayName =
    profile?.display_name?.trim() || user?.email?.split("@")[0] || null;

  const username = profile?.username || user?.email?.split("@")[0] || "user";

  // Synchronize active tab from URL hash
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.toLowerCase().replace("#", "");
      if (hash === "profile" || !hash) {
        setActiveTab("profile");
      } else if (hash === "security" || hash === "password") {
        setActiveTab("security");
      } else if (hash === "membership" || hash === "billing" || hash === "plans") {
        setActiveTab("membership");
      } else if (hash === "credits" || hash === "redeem") {
        setActiveTab("credits");
      } else if (hash === "preferences" || hash === "notifications" || hash === "shortcuts" || hash === "dashboard") {
        setActiveTab("preferences");
      } else if (hash === "danger" || hash === "account") {
        setActiveTab("danger");
      }
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const switchTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    window.history.replaceState(null, "", `#${tab}`);
  };

  // Device-local preferences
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

  // Fetch credit status for Credits tab
  useEffect(() => {
    if (!user) return;
    fetchCreditStatus().then(setCredits).catch(() => {});
  }, [user]);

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

  // Seed profile form display name
  useEffect(() => {
    if (!user) return;
    if (nameEdited.current) return;
    if (profile?.display_name) {
      if (seededForUser.current !== user.id) {
        setName(profile.display_name);
        seededForUser.current = user.id;
      }
    } else if (profile && seededForUser.current !== user.id) {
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
    <main style={{ padding: "clamp(20px, 3.2vw, 44px)", maxWidth: 960, marginInline: "auto" }}>
      <CheckoutModal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} />

      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.33, 1, 0.68, 1] }}
      >
        <p className="eyebrow">Dashboard / Settings</p>
        <h1 className="font-display" style={{ fontSize: "clamp(26px, 3.5vw, 36px)", fontWeight: 740, letterSpacing: "-0.03em", marginTop: 12 }}>
          Account Settings
        </h1>
        <p style={{ fontSize: 14.5, color: "var(--muted)", marginTop: 6 }}>
          Manage your profile identity, security, membership, credits, and workspace preferences.
        </p>
      </motion.div>

      {/* Unconfigured / Guest Notice */}
      {!configured ? (
        <div style={{ ...cardStyle, marginTop: 24, textAlign: "center", padding: "32px 20px" }}>
          <p style={{ fontSize: 16, fontWeight: 650, margin: 0 }}>Sign-in is not configured</p>
          <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6 }}>
            FileFlow’s local conversion tools remain 100% functional without an account. Add Supabase keys to enable accounts and synced history.
          </p>
        </div>
      ) : !user && !loading ? (
        <div style={{ ...cardStyle, marginTop: 24, textAlign: "center", padding: "32px 20px" }}>
          <p style={{ fontSize: 16, fontWeight: 650, margin: 0 }}>You are signed out</p>
          <p style={{ fontSize: 13.5, color: "var(--muted)", marginTop: 6 }}>
            Sign in to access your synchronized profile, preferences, credits, and history.
          </p>
          <Link href="/login?next=/app/settings" className="btn btn-dark" style={{ marginTop: 16, display: "inline-flex" }}>
            Sign in to FileFlow
          </Link>
        </div>
      ) : (
        <>
          {/* Navigation Tabs Bar */}
          <div
            className="no-scrollbar"
            role="tablist"
            aria-label="Settings categories"
            style={{
              display: "flex",
              gap: 6,
              marginTop: 24,
              borderBottom: "1px solid var(--line)",
              overflowX: "auto",
              paddingBottom: 2,
            }}
          >
            {[
              { id: "profile", label: "Profile", icon: User },
              { id: "security", label: "Account & Security", icon: Lock },
              { id: "membership", label: "Membership & Billing", icon: CreditCard },
              { id: "credits", label: "Credits & Redeem", icon: Sparkles },
              { id: "preferences", label: "Preferences & Workspace", icon: Sliders },
              { id: "danger", label: "Danger Zone", icon: AlertTriangle },
            ].map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => switchTab(tab.id as SettingsTab)}
                  style={{
                    border: "none",
                    background: "transparent",
                    borderBottom: isSelected ? "2px solid var(--blue)" : "2px solid transparent",
                    color: isSelected ? "var(--ink)" : "var(--muted)",
                    fontWeight: isSelected ? 650 : 500,
                    fontSize: 13.5,
                    padding: "10px 14px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    whiteSpace: "nowrap",
                    transition: "all 0.15s ease",
                  }}
                >
                  <Icon size={16} style={{ color: isSelected ? "var(--blue)" : "var(--muted)" }} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: PROFILE */}
          {activeTab === "profile" && (
            <motion.div
              id="profile"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{ scrollMarginTop: 90 }}
            >
              {/* Top Profile Header Card */}
              <div
                className="card"
                style={{
                  marginTop: 20,
                  padding: "clamp(20px, 3.2vw, 28px)",
                  borderRadius: 22,
                  display: "flex",
                  gap: 22,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <MembershipAvatar
                    tier={membership.tier}
                    initials={initialsFor(displayName)}
                    size={84}
                    fontSize={24}
                    avatarId={avatarId}
                    avatarUrl={profile?.avatar_url}
                    frameId={profile?.frame_id}
                  />
                </div>

                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <h2 className="font-display" style={{ fontSize: "clamp(20px, 2.5vw, 24px)", fontWeight: 750, letterSpacing: "-0.02em", margin: 0 }}>
                      {displayName ?? "FileFlow user"}
                    </h2>
                    <MembershipBadge tier={membership.tier} size="md" />
                    {profile?.username && (
                      <span style={{ fontSize: 13, color: "var(--muted)", fontWeight: 600 }}>
                        @{profile.username}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 13, color: "var(--muted)" }}>
                    <span>{user?.email}</span>
                    {memberSince && (
                      <>
                        <span>·</span>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <CalendarDays size={13} /> Member since {memberSince}
                        </span>
                      </>
                    )}
                  </div>

                  {profile?.bio && (
                    <p style={{ margin: "8px 0 0", fontSize: 13.5, color: "var(--ink-2)", lineHeight: 1.5, maxWidth: 540 }}>
                      {profile.bio}
                    </p>
                  )}

                  <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                    <Link
                      href={`/app/community/profile/${username}`}
                      className="btn btn-ghost btn-sm"
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}
                    >
                      <ExternalLink size={13} /> View Public Profile
                    </Link>
                  </div>
                </div>
              </div>

              {/* A. Profile Information & Display Name */}
              <form onSubmit={saveName} style={cardStyle}>
                <h3 style={sectionTitle}>Profile Information</h3>
                <p style={sectionText}>This name appears across your dashboard, sidebar, and friends list.</p>

                {profileLoading && (
                  <p role="status" style={{ marginBottom: 14, fontSize: 13, color: "var(--muted)", fontWeight: 600 }}>
                    Loading profile information…
                  </p>
                )}

                {profileError && !profileLoading && (
                  <div
                    role="alert"
                    style={{ marginBottom: 16, fontSize: 13.5, lineHeight: 1.6, color: "#7a4a00", background: "#fdf3e0", borderRadius: 12, padding: "12px 15px", display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}
                  >
                    <span style={{ flex: 1, minWidth: 220 }}>
                      We couldn’t load your saved profile. You can type a name below and save; saving still works.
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

                <div style={{ display: "grid", gap: 16, maxWidth: 540 }}>
                  <div>
                    <label htmlFor="settings-name" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                      Display name
                    </label>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <input
                        id="settings-name"
                        type="text"
                        value={name}
                        disabled={profileLoading}
                        placeholder="Your display name"
                        onChange={(e) => {
                          nameEdited.current = true;
                          setName(e.target.value);
                        }}
                        maxLength={80}
                        style={{ ...authInputStyle, flex: "1 1 240px", width: "auto" }}
                      />
                      <button
                        type="submit"
                        disabled={nameBusy || profileLoading || !name.trim()}
                        className="btn btn-dark"
                        style={{ padding: "11px 20px", fontSize: 13.5, opacity: nameBusy || profileLoading ? 0.7 : 1 }}
                      >
                        {nameBusy ? "Saving…" : "Save Name"}
                      </button>
                    </div>
                    {nameMsg && <p role="status" style={{ marginTop: 8, fontSize: 13, color: "#0b6e4c", fontWeight: 600 }}>{nameMsg}</p>}
                    {nameErr && <p role="alert" style={{ marginTop: 8, fontSize: 13, color: "#b3261e", fontWeight: 600 }}>{nameErr}</p>}
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                      Unique Username
                    </label>
                    <input
                      type="text"
                      disabled
                      value={`@${username}`}
                      style={{ ...authInputStyle, background: "var(--bg-soft)", color: "var(--muted)", cursor: "not-allowed" }}
                    />
                    <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--faint)" }}>
                      Your permanent creator handle used for direct profile links and friend requests.
                    </p>
                  </div>
                </div>

                <div style={{ borderTop: "1px solid var(--line)", marginTop: 22, paddingTop: 18 }}>
                  <PresenceStatusPicker
                    onUpdated={() => {
                      void refreshProfile();
                    }}
                  />
                </div>

                <div style={{ borderTop: "1px solid var(--line)", marginTop: 22, paddingTop: 18 }}>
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
                </div>
              </form>

              {/* B. Profile Photo & Avatars */}
              <div style={cardStyle}>
                <h3 style={sectionTitle}>Profile Photo &amp; Avatar</h3>
                <p style={sectionText}>Upload a custom square photo or select from FileFlow’s avatar library.</p>

                <CustomAvatarEditor
                  tier={membership.tier}
                  initials={initialsFor(displayName)}
                  currentAvatarId={avatarId}
                  currentAvatarUrl={profile?.avatar_url ?? null}
                  onSaved={() => {
                    void refreshProfile();
                  }}
                />

                <div style={{ borderTop: "1px solid var(--line)", marginTop: 20, paddingTop: 18 }}>
                  <AvatarPicker
                    tier={membership.tier}
                    initials={initialsFor(displayName)}
                    currentId={avatarId}
                    onSaved={(id) => {
                      setLocalAvatarId(id);
                      void refreshProfile();
                    }}
                  />
                </div>
              </div>

              {/* C. Avatar Frames & Effects */}
              <div style={cardStyle}>
                <h3 style={sectionTitle}>Avatar Frames &amp; Borders</h3>
                <p style={sectionText}>Equip animated CSS borders and unlocked achievement halos around your avatar.</p>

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
              </div>

              {/* D. Profile Cover / Banner */}
              <div style={cardStyle}>
                <h3 style={sectionTitle}>Profile Header Cover</h3>
                <p style={sectionText}>Select gradient presets or upload a custom 3:1 banner for your creator profile.</p>

                <ProfileCoverEditor
                  tier={membership.tier}
                  currentCoverUrl={profile?.cover_url ?? null}
                  currentCoverPreset={profile?.cover_preset ?? "midnight"}
                  onSaved={() => {
                    void refreshProfile();
                  }}
                />
              </div>
            </motion.div>
          )}

          {/* TAB 2: ACCOUNT & SECURITY */}
          {activeTab === "security" && (
            <motion.div
              id="security"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{ scrollMarginTop: 90 }}
            >
              {/* Change Password Form */}
              <form onSubmit={savePassword} style={cardStyle}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                  <Lock size={18} style={{ color: "var(--blue)" }} />
                  <h3 style={{ ...sectionTitle, margin: 0 }}>Change Password</h3>
                </div>
                <p style={{ ...sectionText, overflowWrap: "anywhere" }}>
                  Update the password for <strong>{user?.email}</strong>. Reusable across all devices.
                </p>

                <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", maxWidth: 540 }}>
                  <div>
                    <label htmlFor="settings-pw" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                      New password
                    </label>
                    <div style={{ position: "relative" }}>
                      <input
                        id="settings-pw"
                        type={showPw ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="At least 6 characters"
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        style={{ ...authInputStyle, paddingRight: 42 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? "Hide password" : "Show password"}
                        style={{
                          position: "absolute",
                          right: 12,
                          top: "50%",
                          transform: "translateY(-50%)",
                          color: "var(--muted)",
                          background: "none",
                          border: "none",
                          padding: 4,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                        }}
                      >
                        {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="settings-pw-confirm" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                      Confirm new password
                    </label>
                    <div style={{ position: "relative" }}>
                      <input
                        id="settings-pw-confirm"
                        type={showPwConfirm ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Repeat new password"
                        value={pwConfirm}
                        onChange={(e) => setPwConfirm(e.target.value)}
                        style={{ ...authInputStyle, paddingRight: 42 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwConfirm((v) => !v)}
                        aria-label={showPwConfirm ? "Hide password" : "Show password"}
                        style={{
                          position: "absolute",
                          right: 12,
                          top: "50%",
                          transform: "translateY(-50%)",
                          color: "var(--muted)",
                          background: "none",
                          border: "none",
                          padding: 4,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                        }}
                      >
                        {showPwConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>

                {pwMsg && <p role="status" style={{ marginTop: 12, fontSize: 13.5, color: "#0b6e4c", fontWeight: 600 }}>{pwMsg}</p>}
                {pwErr && <p role="alert" style={{ marginTop: 12, fontSize: 13.5, color: "#b3261e", fontWeight: 600 }}>{pwErr}</p>}

                <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 18, flexWrap: "wrap" }}>
                  <button type="submit" disabled={pwBusy || !pw.trim()} className="btn btn-dark" style={{ padding: "11px 20px", fontSize: 13.5, opacity: pwBusy || !pw.trim() ? 0.7 : 1 }}>
                    {pwBusy ? "Updating…" : "Update Password"}
                  </button>
                  <Link href="/forgot-password" style={{ fontSize: 13, color: "var(--blue)", fontWeight: 600 }}>
                    Forgot password? Request recovery link
                  </Link>
                </div>
              </form>

              {/* Security Center Launch Card */}
              <div style={cardStyle}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                  <ShieldCheck size={18} style={{ color: "var(--blue)" }} />
                  <h3 style={{ ...sectionTitle, margin: 0 }}>Account Security Center</h3>
                </div>
                <p style={sectionText}>
                  Manage active browser sessions, globally revoke authentication tokens, audit chronological security activity, and manage blocked users.
                </p>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <Link
                    href="/app/security"
                    className="btn btn-dark"
                    style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, padding: "11px 18px", textDecoration: "none" }}
                  >
                    <ShieldCheck size={16} /> Open Security Center <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 3: MEMBERSHIP & BILLING */}
          {activeTab === "membership" && (
            <motion.div
              id="membership"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{ scrollMarginTop: 90 }}
            >
              {/* Current Plan Overview Card */}
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--faint)" }}>
                      Active Plan
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                      <h3 style={{ fontSize: 22, fontWeight: 750, margin: 0, textTransform: "capitalize" }}>
                        {membership.tier === "developer" ? "Developer Unlimited" : `${membership.tier} Tier`}
                      </h3>
                      <MembershipBadge tier={membership.tier} size="md" />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(true)}
                    className="btn btn-blue"
                    style={{ padding: "10px 18px", fontSize: 13.5 }}
                  >
                    {membership.tier === "free" ? "Upgrade to Pro" : "Change Plan"}
                  </button>
                </div>

                <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 16px", lineHeight: 1.55 }}>
                  {membership.tier !== "free"
                    ? "Your account enjoys unlimited browser-local conversions, custom 8MB covers, exclusive frames, and share analytics."
                    : "Free accounts include 20 browser-local operations daily, default avatars, and standard share limits."}
                </p>

                {membership.periodEnd && (
                  <div style={{ padding: "10px 14px", borderRadius: 10, background: "var(--bg-soft)", fontSize: 13, color: "var(--ink-2)", marginBottom: 16 }}>
                    Current billing period ends: <strong>{new Date(membership.periodEnd).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</strong>
                  </div>
                )}

                <div style={{ borderTop: "1px solid var(--line)", paddingTop: 16, display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <Link href="/app/usage" className="btn btn-secondary btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                    View Storage &amp; Usage Center <ArrowRight size={13} />
                  </Link>
                </div>
              </div>

              {/* Plan Perks Checklist */}
              <div style={cardStyle}>
                <h3 style={sectionTitle}>Included Plan Entitlements</h3>
                <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                  {[
                    "Unlimited client-side conversions and compression",
                    "Custom avatar photo uploads with zoom and pan crop",
                    "Custom 8 MB profile cover banner uploads",
                    "Exclusive animated avatar frames (Aurora, Neon, Gold)",
                    "Password-protected and expiring file sharing",
                    "Comprehensive share analytics with real-time views and downloads",
                    "0 B cloud storage footprint for in-browser file workflows",
                  ].map((perk, i) => (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5 }}>
                      <CheckCircle2 size={16} style={{ color: "var(--green)", flexShrink: 0 }} />
                      <span>{perk}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 4: CREDITS & REDEEM */}
          {activeTab === "credits" && (
            <motion.div
              id="credits"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{ scrollMarginTop: 90 }}
            >
              {/* Credits Balance Card */}
              <div style={cardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Sparkles size={18} style={{ color: "#d97706" }} />
                    <h3 style={{ ...sectionTitle, margin: 0 }}>Credit Balance</h3>
                  </div>
                  <Link href="/app/usage" style={{ fontSize: 12.5, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
                    Usage History →
                  </Link>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12 }}>
                  <div style={{ padding: "14px 16px", borderRadius: 12, background: "var(--bg-soft)" }}>
                    <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Daily Operations</span>
                    <div style={{ fontSize: 22, fontWeight: 750, marginTop: 4 }}>
                      {membership.tier === "developer" ? "Unlimited" : `${credits?.dailyRemaining ?? 20} remaining`}
                    </div>
                    <span style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2, display: "block" }}>
                      Resets daily at 00:00 UTC
                    </span>
                  </div>

                  <div style={{ padding: "14px 16px", borderRadius: 12, background: "var(--bg-soft)" }}>
                    <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 600 }}>Bonus Credits</span>
                    <div style={{ fontSize: 22, fontWeight: 750, marginTop: 4 }}>
                      +{credits?.bonusBalance ?? 0}
                    </div>
                    <span style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2, display: "block" }}>
                      Rollover credits never expire
                    </span>
                  </div>
                </div>
              </div>

              {/* Redeem Code Section */}
              <RedeemSection />
            </motion.div>
          )}

          {/* TAB 5: PREFERENCES & WORKSPACE */}
          {activeTab === "preferences" && (
            <motion.div
              id="preferences"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{ scrollMarginTop: 90 }}
            >
              {/* Device Preferences */}
              <div style={{ marginTop: 20, background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 22, overflow: "hidden" }}>
                {PREFS.map((p, i) => {
                  const Icon = p.icon;
                  const isToggle = p.key === "notif" || p.key === "motion";
                  return (
                    <div
                      key={p.key}
                      className="settings-pref-row"
                      style={{ display: "flex", gap: 16, alignItems: "center", padding: "20px 24px", borderTop: i ? "1px solid var(--line)" : "none" }}
                    >
                      <span style={{ width: 42, height: 42, borderRadius: 12, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--blue)", flexShrink: 0 }}>
                        <Icon size={18} />
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 15, fontWeight: 650, margin: 0 }}>{p.title}</p>
                        <p style={{ fontSize: 13, lineHeight: 1.55, color: "var(--muted)", margin: "2px 0 0" }}>{p.text}</p>
                      </div>
                      {isToggle ? (
                        <button
                          role="switch"
                          aria-checked={!!on[p.key]}
                          aria-label={p.title}
                          onClick={() => togglePref(p.key)}
                          style={{
                            width: 50,
                            height: 28,
                            borderRadius: 999,
                            background: on[p.key] ? "var(--blue)" : "var(--line-2)",
                            position: "relative",
                            flexShrink: 0,
                            transition: "background .3s",
                            border: "none",
                            cursor: "pointer",
                          }}
                        >
                          <motion.span
                            animate={{ x: on[p.key] ? 23 : 3 }}
                            transition={{ type: "spring", stiffness: 500, damping: 32 }}
                            style={{ position: "absolute", top: 3, left: 0, width: 22, height: 22, borderRadius: 999, background: "#fff", boxShadow: "0 2px 5px rgba(0,0,0,.2)" }}
                          />
                        </button>
                      ) : (
                        <ChevronRight size={18} style={{ color: "var(--faint)", flexShrink: 0 }} />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Dashboard Layout Preferences */}
              <DashboardWorkspacePreferences />

              {/* Onboarding & Usage Preferences */}
              <OnboardingUsageSection />

              {/* Keyboard Shortcuts Editor */}
              <KeyboardShortcutsEditor />
            </motion.div>
          )}

          {/* TAB 6: DANGER ZONE */}
          {activeTab === "danger" && (
            <motion.div
              id="danger"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{ scrollMarginTop: 90 }}
            >
              {/* Account Sign Out Card */}
              <div style={cardStyle}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                  <LogOut size={18} style={{ color: "var(--ink)" }} />
                  <h3 style={{ ...sectionTitle, margin: 0 }}>Sign Out</h3>
                </div>
                <p style={sectionText}>
                  Sign out of FileFlow on this browser. Your processing history and saved collections will remain safely synced in your account.
                </p>

                <dl style={{ display: "grid", gap: 10, fontSize: 13.5, marginBottom: 18, maxWidth: 440 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <dt style={{ color: "var(--muted)" }}>Signed in as</dt>
                    <dd style={{ fontWeight: 600 }}>{user?.email}</dd>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <dt style={{ color: "var(--muted)" }}>Account UID</dt>
                    <dd style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: "var(--muted)" }}>{user?.id}</dd>
                  </div>
                </dl>

                <button onClick={handleSignOut} className="btn btn-ghost" style={{ padding: "10px 18px", fontSize: 13.5 }}>
                  <LogOut size={15} /> Sign out of this device
                </button>
              </div>

              {/* Account Deletion Card */}
              <div style={{ ...cardStyle, border: "1px solid rgba(225, 29, 72, 0.25)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                  <Trash2 size={18} style={{ color: "var(--danger, #e11d48)" }} />
                  <h3 style={{ ...sectionTitle, margin: 0, color: "var(--danger, #e11d48)" }}>Account Deletion</h3>
                </div>
                <p style={{ ...sectionText, color: "var(--ink-2)" }}>
                  Permanent account deletion includes a mandatory <strong>14-day recovery grace period</strong>. Active paid gateway subscriptions must be cancelled directly with the provider.
                </p>

                <Link
                  href="/app/security"
                  className="btn btn-danger"
                  style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, padding: "11px 18px", textDecoration: "none" }}
                >
                  <Trash2 size={15} /> Manage Account Deletion in Security Center
                </Link>
              </div>
            </motion.div>
          )}
        </>
      )}

      <style>{`@media (max-width: 560px) { .settings-pref-row { padding: 16px 18px !important; gap: 12px !important; } }`}</style>
    </main>
  );
}
