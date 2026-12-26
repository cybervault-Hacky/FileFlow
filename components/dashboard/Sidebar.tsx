"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutGrid,
  Layers,
  Image as ImageIcon,
  FileText,
  Clock,
  Settings,
  Menu,
  X,
  Upload,
  ArrowUpRight,
  LogOut,
  Users,
  MessageCircle,
  ShieldCheck,
  Globe,
  Bookmark,
  Activity,
  Bell,
  Search,
  Briefcase,
  Sparkles,
  HardDrive,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { initialsFor } from "@/lib/supabase/profile";
import MembershipAvatar from "@/components/membership/MembershipAvatar";
import MembershipBadge from "@/components/membership/MembershipBadge";
import { useMembership } from "@/components/membership/useMembership";
import { fetchSocialCounts, type SocialCounts } from "@/lib/social/client";
import NotificationsBell from "@/components/dashboard/NotificationsBell";
import Logo from "@/components/layout/Logo";

const NAV = [
  { label: "Overview", href: "/app", icon: LayoutGrid },
  { label: "Onboarding", href: "/app/onboarding", icon: Sparkles },
  { label: "My Workspace", href: "/app/workspace", icon: Briefcase },
  { label: "All Tools", href: "/app#tools", icon: Layers },
  { label: "Image Tools", href: "/app?tools=image#tools", icon: ImageIcon },
  { label: "PDF Tools", href: "/app?tools=pdf#tools", icon: FileText },
  { label: "Saved Items", href: "/app/saved", icon: Bookmark },
  { label: "Activity", href: "/app/activity", icon: Activity },
  { label: "Storage & Usage", href: "/app/usage", icon: HardDrive },
  { label: "Recent Files", href: "/app#recent", icon: Clock },
  { label: "Friends", href: "/app/friends", icon: Users },
  { label: "Chat", href: "/app/chat", icon: MessageCircle },
  { label: "Community", href: "/app/community", icon: Globe },
  { label: "Notifications", href: "/app/notifications", icon: Bell },
  { label: "Security", href: "/app/security", icon: ShieldCheck },
  { label: "Settings", href: "/app/settings", icon: Settings },
];

function NavList({ onNavigate, pillId = "sb-pill" }: { onNavigate?: () => void; pillId?: string }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const membership = useMembership();
  /* Developer Control Center link — rendered only when the SERVER-
     resolved tier is Developer; every API behind it re-verifies. */
  const navItems =
    membership.tier === "developer"
      ? [
          ...NAV.slice(0, -1),
          { label: "Control Center", href: "/app/developer", icon: ShieldCheck },
          NAV[NAV.length - 1],
        ]
      : NAV;
  const [counts, setCounts] = useState<SocialCounts | null>(null);
  /* Genuine badges only: pending friend requests / unread messages from
     the server (polled; zero hides the badge entirely). */
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () => { void fetchSocialCounts().then((c) => { if (alive && c) setCounts(c); }); };
    load();
    const id = window.setInterval(load, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, [user]);
  const badgeFor = (label: string): number =>
    label === "Friends" ? counts?.pendingRequests ?? 0 :
    label === "Chat" ? counts?.unreadMessages ?? 0 : 0;
  const isActive = (label: string) => {
    if (label === "Settings") return pathname === "/app/settings";
    if (label === "Security") return pathname.startsWith("/app/security");
    if (label === "Onboarding") return pathname.startsWith("/app/onboarding");
    if (label === "Storage & Usage") return pathname.startsWith("/app/usage");
    if (label === "My Workspace") return pathname.startsWith("/app/workspace");
    if (label === "Friends") return pathname === "/app/friends";
    if (label === "Chat") return pathname.startsWith("/app/chat");
    if (label === "Community") return pathname.startsWith("/app/community");
    if (label === "Saved Items") return pathname.startsWith("/app/saved");
    if (label === "Activity") return pathname.startsWith("/app/activity");
    if (label === "Notifications") return pathname.startsWith("/app/notifications");
    if (label === "Control Center") return pathname.startsWith("/app/developer");
    if (label === "Overview") return pathname === "/app";
    return false;
  };

  return (
    <motion.nav
      aria-label="Dashboard"
      style={{ display: "grid", gap: 4 }}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.05 } } }}
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.label);
        return (
          <motion.div
            key={item.label}
            variants={{
              hidden: { opacity: 0, x: -10 },
              show: { opacity: 1, x: 0, transition: { duration: 0.35, ease: [0.33, 1, 0.68, 1] as const } },
            }}
          >
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "11px 14px",
                borderRadius: 13,
                fontSize: 14.5,
                fontWeight: active ? 650 : 550,
                color: active ? "#fff" : "var(--ink-2)",
                transition: "color .25s",
              }}
              onMouseEnter={(e) => {
                if (!active) e.currentTarget.style.background = "rgba(17,19,24,.05)";
              }}
              onMouseLeave={(e) => {
                if (!active) e.currentTarget.style.background = "transparent";
              }}
            >
              {active && (
                <motion.span
                  layoutId={pillId}
                  aria-hidden
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  style={{ position: "absolute", inset: 0, borderRadius: 13, background: "var(--ink)" }}
                />
              )}
              <span style={{ position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}>
                <Icon size={18} style={{ color: active ? "#7ea2ff" : "var(--muted)", transition: "color .25s", flexShrink: 0 }} />
                {item.label}
                {badgeFor(item.label) > 0 ? (
                  <span style={{ marginLeft: "auto", minWidth: 20, height: 20, padding: "0 6px", borderRadius: 999, background: "var(--blue)", color: "#fff", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                    {badgeFor(item.label)}
                  </span>
                ) : active && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: 999, background: "var(--blue)" }} />}
              </span>
            </Link>
          </motion.div>
        );
      })}
    </motion.nav>
  );
}

function SidebarBody({ onNavigate, pillId = "sb-pill" }: { onNavigate?: () => void; pillId?: string }) {
  const { user, profile, profileLoading, configured, signOut } = useAuth();
  const router = useRouter();
  const displayName =
    profile?.display_name?.trim() || user?.email?.split("@")[0] || null;
  /* While the saved profile is still loading, say so instead of flashing
     the email-derived fallback as if it were the saved name. */
  const nameLabel = profileLoading && user && !profile ? "Loading profile…" : displayName ?? "Guest";
  const membership = useMembership();

  const handleSignOut = async () => {
    onNavigate?.();
    await signOut();
    router.replace("/login");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "18px 16px" }}>
      <div style={{ padding: "0 8px 16px" }}>
        <Link
          href="/app"
          onClick={onNavigate}
          aria-label="FileFlow Dashboard"
          style={{ display: "inline-flex", textDecoration: "none" }}
        >
          <Logo />
        </Link>
      </div>

      <button
        type="button"
        onClick={() => {
          onNavigate?.();
          window.dispatchEvent(new CustomEvent("fileflow:open-palette"));
        }}
        aria-label="Open Command Palette"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "10px 14px",
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--surface)",
          color: "var(--muted)",
          fontSize: 13.5,
          fontWeight: 550,
          cursor: "pointer",
          marginBottom: 14,
          transition: "border-color 0.2s, color 0.2s",
        }}
      >
        <Search size={15} style={{ color: "var(--muted)" }} />
        <span style={{ flex: 1, textAlign: "left" }}>Search tools, pages…</span>
        <kbd
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            padding: "2px 6px",
            borderRadius: 5,
            background: "var(--bg-soft)",
            border: "1px solid var(--line)",
            color: "var(--ink-2)",
          }}
        >
          ⌘K
        </kbd>
      </button>

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", margin: "0 -8px", padding: "0 8px", scrollbarWidth: "thin", scrollbarColor: "var(--line-2) transparent" }}>
        <p style={{ fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", color: "var(--faint)", fontWeight: 700, padding: "0 14px", marginBottom: 10 }}>
          Workspace
        </p>
        <NavList onNavigate={onNavigate} pillId={pillId} />
      </div>

      <div
        style={{
          marginTop: "auto",
          background: "var(--ink)",
          color: "#fff",
          borderRadius: 18,
          padding: 18,
        }}
      >
        <p className="font-display" style={{ fontSize: 15, fontWeight: 680, letterSpacing: "-0.01em" }}>
          {user ? "History synced" : configured ? "Sign in to sync history" : "Browser-local tools"}
        </p>
        <p style={{ fontSize: 12.5, lineHeight: 1.6, color: "#a7adb8", marginTop: 6 }}>
          {user
            ? "Finished files are saved to your history. The files themselves never leave your browser."
            : configured
              ? "Create a free account and your completed conversions will be listed in Recent files."
              : "Everything runs in your browser. Add Supabase keys to enable accounts and synced history."}
        </p>
        <Link
          href={user ? "/app/settings" : configured ? "/login" : "/#pricing"}
          onClick={onNavigate}
          style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, fontWeight: 650, color: "#7ea2ff", marginTop: 12 }}
        >
          {user ? "Account settings" : configured ? "Sign in" : "View plans"} <ArrowUpRight size={14} />
        </Link>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "16px 8px 2px", marginTop: 14, borderTop: "1px solid var(--line)" }}>
        <Link
          href="/app/settings#profile"
          onClick={onNavigate}
          aria-label="View profile"
          title="View profile"
          style={{ display: "flex", alignItems: "center", gap: 11, flex: 1, minWidth: 0, color: "inherit", textDecoration: "none", borderRadius: 12, padding: "2px 4px", margin: "-2px -4px" }}
        >
          <MembershipAvatar tier={membership.tier} initials={initialsFor(displayName)} size={38} fontSize={13} avatarId={profile?.avatar_id} avatarUrl={profile?.avatar_url} frameId={profile?.frame_id} />
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
              <span style={{ fontSize: 14, fontWeight: 650, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>
                {nameLabel}
              </span>
              <MembershipBadge tier={membership.tier} size="sm" />
            </span>
            <span style={{ fontSize: 12, color: "var(--muted)", display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {configured ? (user?.email ?? "Not signed in") : "Sign-in not configured"}
            </span>
          </span>
        </Link>
        {user && <NotificationsBell />}
        {user && (
          <button
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            style={{ width: 36, height: 36, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)", flexShrink: 0 }}
          >
            <LogOut size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

export default function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <>
      {/* desktop sidebar */}
      <aside
        className="desk-sidebar"
        style={{
          width: 264,
          flexShrink: 0,
          position: "sticky",
          top: 0,
          height: "100dvh",
          background: "var(--bg)",
          borderRight: "1px solid var(--line)",
          zIndex: 40,
        }}
      >
        <SidebarBody pillId="sb-pill-desktop" />
      </aside>

      {/* mobile top bar */}
      <div
        className="mobile-topbar"
        style={{
          display: "none",
          position: "sticky",
          top: 0,
          zIndex: 40,
          background: "rgba(250,249,246,.9)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid var(--line)",
          padding: "12px 18px",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Link href="/app" style={{ display: "inline-flex", textDecoration: "none" }}>
          <Logo />
        </Link>
        <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
          <a href="#upload" className="btn btn-blue" style={{ padding: "9px 15px", fontSize: 13 }}>
            <Upload size={14} /> Upload
          </a>
          <button
            aria-label="Open navigation"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
            style={{ width: 40, height: 40, borderRadius: 12, border: "1px solid var(--line-2)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <Menu size={18} />
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              style={{ position: "fixed", inset: 0, background: "rgba(17,19,24,.45)", zIndex: 60 }}
            />
            <motion.div
              initial={{ x: "-104%" }}
              animate={{ x: 0 }}
              exit={{ x: "-104%" }}
              transition={{ duration: 0.45, ease: [0.33, 1, 0.68, 1] }}
              style={{
                position: "fixed",
                top: 0,
                left: 0,
                bottom: 0,
                width: "min(84vw, 320px)",
                background: "var(--bg)",
                overflowY: "auto",
                zIndex: 61,
                boxShadow: "0 30px 60px rgba(17,19,24,.35)",
              }}
            >
              <button
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                style={{ position: "absolute", top: 16, right: 16, width: 38, height: 38, borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}
              >
                <X size={17} />
              </button>
              <SidebarBody pillId="sb-pill-mobile" onNavigate={() => setMobileOpen(false)} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <style>{`@media (max-width: 1023px){ .desk-sidebar{display:none} .mobile-topbar{display:flex !important} }`}</style>
    </>
  );
}
