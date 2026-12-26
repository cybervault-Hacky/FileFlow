"use client";

import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Command,
  ArrowRight,
  Clock,
  Sparkles,
  Layers,
  Settings,
  Users,
  MessageCircle,
  Globe,
  Bookmark,
  Activity,
  ShieldCheck,
  FileText,
  Image as ImageIcon,
  Zap,
  Lock,
  X,
  CreditCard,
  Gift,
  Briefcase,
  Keyboard,
  LayoutGrid,
  HardDrive,
} from "lucide-react";
import { TOOLS, type Tool } from "@/lib/tools";
import { useMembership } from "@/components/membership/useMembership";

export interface CommandItem {
  id: string;
  title: string;
  description: string;
  category: "Tools" | "Navigation" | "Settings" | "Community" | "Actions";
  keywords?: string[];
  icon: React.ElementType;
  action: () => void;
  requiredTier?: "free" | "pro" | "team" | "developer";
  badge?: string;
  shortcut?: string;
}

const RECENT_KEY = "fileflow:palette:recents";
const FREQ_KEY = "fileflow:palette:frequency";

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [frequencies, setFrequencies] = useState<Record<string, number>>({});
  const router = useRouter();
  const membership = useMembership();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Load recents and frequency from localStorage
  useEffect(() => {
    try {
      const rec = localStorage.getItem(RECENT_KEY);
      if (rec) setRecentIds(JSON.parse(rec));
      const freq = localStorage.getItem(FREQ_KEY);
      if (freq) setFrequencies(JSON.parse(freq));
    } catch {
      /* no-op */
    }
  }, []);

  // Listen for global Ctrl+K / Cmd+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Listen for custom open event
  useEffect(() => {
    const onOpenCustom = () => setOpen(true);
    window.addEventListener("fileflow:open-palette", onOpenCustom);
    return () => window.removeEventListener("fileflow:open-palette", onOpenCustom);
  }, []);

  // Focus input on open
  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const executeItem = useCallback(
    (item: CommandItem) => {
      setOpen(false);

      // Record recent
      try {
        const nextRecents = [item.id, ...recentIds.filter((id) => id !== item.id)].slice(0, 5);
        setRecentIds(nextRecents);
        localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecents));

        const nextFreq = { ...frequencies, [item.id]: (frequencies[item.id] ?? 0) + 1 };
        setFrequencies(nextFreq);
        localStorage.setItem(FREQ_KEY, JSON.stringify(nextFreq));
      } catch {
        /* no-op */
      }

      item.action();
    },
    [recentIds, frequencies]
  );

  // Define commands catalog
  const allCommands = useMemo<CommandItem[]>(() => {
    const cmds: CommandItem[] = [];

    // 1. All 16 Tools
    TOOLS.forEach((tool: Tool) => {
      cmds.push({
        id: `tool:${tool.slug}`,
        title: tool.title,
        description: tool.description,
        category: "Tools",
        keywords: [tool.short, tool.formats, tool.slug, tool.category],
        icon: tool.category === "PDF tools" ? FileText : ImageIcon,
        action: () => router.push(`/app/tools/${tool.slug}`),
        badge: tool.chip,
      });
    });

    // 2. Navigation Pages
    cmds.push(
      {
        id: "nav:overview",
        title: "Overview",
        description: "Dashboard home, metrics, and quick drop zones",
        category: "Navigation",
        keywords: ["home", "dashboard", "metrics"],
        icon: Layers,
        action: () => router.push("/app"),
        shortcut: "G O",
      },
      {
        id: "nav:onboarding",
        title: "Onboarding Checklist",
        description: "Smart getting-started tasks, completion progress, and quick setups",
        category: "Navigation",
        keywords: ["onboarding", "checklist", "setup", "getting started", "welcome"],
        icon: Sparkles,
        action: () => router.push("/app/onboarding"),
        shortcut: "G G",
      },
      {
        id: "nav:usage",
        title: "Storage & Usage Center",
        description: "Cloud storage breakdown, daily operation limits, and privacy accounting",
        category: "Navigation",
        keywords: ["storage", "usage", "limits", "credits", "quota", "plan", "allowance"],
        icon: HardDrive,
        action: () => router.push("/app/usage"),
        shortcut: "G U",
      },
      {
        id: "nav:security",
        title: "Account Security Center",
        description: "Audit sessions, manage authentication providers, password, and privacy",
        category: "Navigation",
        keywords: ["security", "password", "sessions", "auth", "privacy", "blocked", "deletion", "danger"],
        icon: ShieldCheck,
        action: () => router.push("/app/security"),
        shortcut: "G S",
      },
      {
        id: "nav:workspace",
        title: "My Workspace",
        description: "Personal workspace hub with pinned tools and custom sections",
        category: "Navigation",
        keywords: ["workspace", "pinned", "sections", "tools", "hub"],
        icon: Briefcase,
        action: () => router.push("/app/workspace"),
        shortcut: "G W",
      },
      {
        id: "nav:saved",
        title: "Saved Items & Bookmarks",
        description: "Universal bookmarks, favorite tools, and collections",
        category: "Navigation",
        keywords: ["bookmarks", "favorites", "collections", "saved"],
        icon: Bookmark,
        action: () => router.push("/app/saved"),
        shortcut: "G B",
      },
      {
        id: "nav:activity",
        title: "Activity Timeline",
        description: "Chronological history of file conversions, shares, and events",
        category: "Navigation",
        keywords: ["history", "timeline", "logs", "downloads"],
        icon: Activity,
        action: () => router.push("/app/activity"),
        shortcut: "G A",
      },
      {
        id: "nav:notifications",
        title: "Notification Center",
        description: "Manage notifications, category filters, and preferences",
        category: "Navigation",
        keywords: ["notifications", "alerts", "inbox", "bell"],
        icon: Zap,
        action: () => router.push("/app/notifications"),
        shortcut: "G N",
      },
      {
        id: "nav:friends",
        title: "Friends & Social",
        description: "Manage friend requests, presence, and connections",
        category: "Navigation",
        keywords: ["friends", "social", "people", "requests"],
        icon: Users,
        action: () => router.push("/app/friends"),
        shortcut: "G F",
      },
      {
        id: "nav:chat",
        title: "Chat & Messages",
        description: "Direct real-time messaging and peer file transfers",
        category: "Navigation",
        keywords: ["chat", "messages", "dm", "conversation"],
        icon: MessageCircle,
        action: () => router.push("/app/chat"),
        shortcut: "G C",
      },
      {
        id: "nav:community",
        title: "Community Feed & Creators",
        description: "Discover workflows, resources, and follow creators",
        category: "Navigation",
        keywords: ["community", "feed", "posts", "workflows", "resources"],
        icon: Globe,
        action: () => router.push("/app/community"),
      }
    );

    // Developer Control Center if user is developer
    if (membership.tier === "developer") {
      cmds.push({
        id: "nav:developer",
        title: "Developer Control Center",
        description: "Review creator verifications, audit logs, and payments",
        category: "Navigation",
        keywords: ["admin", "developer", "verification", "audit", "control"],
        icon: ShieldCheck,
        action: () => router.push("/app/developer"),
        badge: "Developer",
      });
    }

    // 3. Settings Sections
    cmds.push(
      {
        id: "set:profile",
        title: "Edit Profile & Bio",
        description: "Change display name, avatar photo, bio, and social links",
        category: "Settings",
        keywords: ["profile", "bio", "social", "display name"],
        icon: Settings,
        action: () => router.push("/app/settings#profile"),
      },
      {
        id: "set:frame",
        title: "Avatar Frame Picker",
        description: "Select professional avatar borders and glowing frames",
        category: "Settings",
        keywords: ["frame", "border", "avatar frame", "aurora", "neon"],
        icon: Sparkles,
        action: () => router.push("/app/settings#profile"),
      },
      {
        id: "set:cover",
        title: "Profile Cover Banner",
        description: "Customize profile header gradient or upload 3:1 banner",
        category: "Settings",
        keywords: ["cover", "banner", "header", "gradient"],
        icon: ImageIcon,
        action: () => router.push("/app/settings#profile"),
      },
      {
        id: "set:presence",
        title: "Change Presence Status",
        description: "Set status to Online, Away, Busy, DND, or Invisible",
        category: "Settings",
        keywords: ["presence", "status", "online", "invisible", "dnd", "away", "busy"],
        icon: Users,
        action: () => router.push("/app/settings#profile"),
      },
      {
        id: "set:password",
        title: "Password & Security",
        description: "Change password and manage account security",
        category: "Settings",
        keywords: ["password", "security", "credentials"],
        icon: Lock,
        action: () => router.push("/app/settings#security"),
      },
      {
        id: "set:membership",
        title: "Membership & Billing",
        description: "View active plan, upgrade to Pro/Team, or manage subscription",
        category: "Settings",
        keywords: ["pro", "team", "membership", "billing", "subscription", "upgrade"],
        icon: CreditCard,
        action: () => router.push("/app/settings#membership"),
      },
      {
        id: "set:redeem",
        title: "Redeem Promo Code",
        description: "Claim promotional codes and membership extensions",
        category: "Settings",
        keywords: ["redeem", "promo", "voucher", "code"],
        icon: Gift,
        action: () => router.push("/app/settings#redeem"),
      }
    );

    // 4. Quick Actions
    cmds.push(
      {
        id: "act:customize-dashboard",
        title: "Customize Dashboard Layout",
        description: "Reorder, resize, or toggle widgets on your dashboard",
        category: "Actions",
        keywords: ["dashboard", "customize", "layout", "widgets", "reorder"],
        icon: LayoutGrid,
        action: () => {
          router.push("/app");
          setTimeout(() => window.dispatchEvent(new CustomEvent("fileflow:customize-dashboard")), 100);
        },
        shortcut: "⌘⇧E",
      },
      {
        id: "act:shortcuts-help",
        title: "Keyboard Shortcuts Reference",
        description: "View all active keyboard shortcuts and navigation hotkeys",
        category: "Actions",
        keywords: ["shortcuts", "hotkeys", "keyboard", "help"],
        icon: Keyboard,
        action: () => window.dispatchEvent(new CustomEvent("fileflow:open-shortcuts-help")),
        shortcut: "?",
      },
      {
        id: "act:new-workflow",
        title: "Create Image Workflow",
        description: "Build a chain of image steps for batch execution",
        category: "Actions",
        keywords: ["workflow", "automate", "pipeline", "batch"],
        icon: Zap,
        action: () => router.push("/app/tools/workflow-builder"),
      },
      {
        id: "act:upgrade-pro",
        title: "Upgrade to FileFlow Pro",
        description: "Unlock unlimited file batches, 4K OCR, and premium frames",
        category: "Actions",
        keywords: ["upgrade", "pro", "plan", "checkout"],
        icon: Sparkles,
        action: () => router.push("/app/checkout"),
        badge: "Pro",
      }
    );

    return cmds;
  }, [router, membership.tier]);

  // Filter and rank commands based on query, recents, and frequencies
  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // If no query, show Recents followed by Frequent/Popular
      const recents: CommandItem[] = [];
      const others: CommandItem[] = [];

      recentIds.forEach((id) => {
        const found = allCommands.find((c) => c.id === id);
        if (found) recents.push(found);
      });

      // Fill remaining with frequently used or default tools/nav
      allCommands.forEach((c) => {
        if (!recents.some((r) => r.id === c.id)) {
          others.push(c);
        }
      });

      others.sort((a, b) => (frequencies[b.id] ?? 0) - (frequencies[a.id] ?? 0));

      return [...recents, ...others.slice(0, 15)];
    }

    return allCommands.filter((cmd) => {
      if (cmd.title.toLowerCase().includes(q)) return true;
      if (cmd.description.toLowerCase().includes(q)) return true;
      if (cmd.category.toLowerCase().includes(q)) return true;
      if (cmd.keywords?.some((k) => k.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [query, allCommands, recentIds, frequencies]);

  // Group filtered items by category
  const grouped = useMemo(() => {
    const map = new Map<string, CommandItem[]>();
    filteredCommands.forEach((cmd) => {
      const list = map.get(cmd.category) ?? [];
      list.push(cmd);
      map.set(cmd.category, list);
    });
    return Array.from(map.entries());
  }, [filteredCommands]);

  // Keyboard navigation within list
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredCommands.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filteredCommands.length) % Math.max(1, filteredCommands.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        executeItem(filteredCommands[selectedIndex]);
      }
    }
  };

  // Ensure selected item is visible in view
  useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.querySelector('[data-selected="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex]);

  // Helper to highlight matching text
  const highlightMatch = (text: string, q: string) => {
    if (!q.trim()) return text;
    const regex = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    const parts = text.split(regex);
    return parts.map((part, i) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark key={i} style={{ background: "rgba(36, 91, 255, 0.2)", color: "var(--ink)", borderRadius: 3, padding: "0 2px" }}>
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  if (!open) return null;

  let flatCounter = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(10, 12, 16, 0.65)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "12dvh 16px 20px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        style={{
          width: "min(640px, 100%)",
          maxHeight: "min(560px, 75dvh)",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 20,
          boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Search header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "16px 20px",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <Search size={18} style={{ color: "var(--muted)", flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Type a tool, page, action, or setting…"
            aria-label="Search command palette"
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              fontSize: 16,
              color: "var(--ink)",
              fontFamily: "inherit",
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search query"
              style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
            >
              <X size={15} />
            </button>
          )}
          <span
            style={{
              fontSize: 11,
              fontWeight: 650,
              padding: "3px 7px",
              borderRadius: 6,
              background: "var(--bg-soft)",
              border: "1px solid var(--line)",
              color: "var(--muted)",
            }}
          >
            ESC
          </span>
        </div>

        {/* Results list */}
        <div
          ref={listRef}
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "10px 8px 14px",
          }}
        >
          {filteredCommands.length === 0 ? (
            <div style={{ padding: "40px 20px", textAlign: "center", color: "var(--muted)" }}>
              <Command size={28} style={{ margin: "0 auto 12px", opacity: 0.4 }} />
              <p style={{ margin: 0, fontSize: 14.5, fontWeight: 650, color: "var(--ink)" }}>No commands found</p>
              <p style={{ margin: "4px 0 0", fontSize: 13 }}>
                We couldn’t find anything matching &ldquo;{query}&rdquo;. Try searching for &ldquo;converter&rdquo;, &ldquo;workflow&rdquo;, or &ldquo;settings&rdquo;.
              </p>
            </div>
          ) : (
            grouped.map(([category, items]) => (
              <div key={category} style={{ marginBottom: 12 }}>
                <div
                  style={{
                    padding: "6px 12px",
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    color: "var(--muted)",
                  }}
                >
                  {category}
                </div>
                {items.map((item) => {
                  const currentIndex = flatCounter++;
                  const isSelected = currentIndex === selectedIndex;
                  const Icon = item.icon;

                  return (
                    <div
                      key={item.id}
                      data-selected={isSelected ? "true" : undefined}
                      onClick={() => executeItem(item)}
                      onMouseEnter={() => setSelectedIndex(currentIndex)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "10px 14px",
                        borderRadius: 12,
                        cursor: "pointer",
                        background: isSelected ? "var(--bg-soft)" : "transparent",
                        transition: "background 0.15s ease",
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: isSelected ? "var(--ink)" : "var(--surface)",
                          color: isSelected ? "var(--surface)" : "var(--ink-2)",
                          border: "1px solid var(--line)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          transition: "all 0.15s ease",
                        }}
                      >
                        <Icon size={16} />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 14, fontWeight: 650, color: "var(--ink)" }}>
                            {highlightMatch(item.title, query)}
                          </span>
                          {item.badge && (
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: "1px 6px",
                                borderRadius: 6,
                                background: item.badge === "Pro" ? "rgba(36, 91, 255, 0.12)" : "var(--bg-soft)",
                                color: item.badge === "Pro" ? "var(--blue)" : "var(--muted)",
                                border: "1px solid var(--line)",
                              }}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <p
                          style={{
                            margin: "2px 0 0",
                            fontSize: 12,
                            color: "var(--muted)",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {highlightMatch(item.description, query)}
                        </p>
                      </div>

                      {item.shortcut && (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 650,
                            color: "var(--muted)",
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "var(--bg-soft)",
                          }}
                        >
                          {item.shortcut}
                        </span>
                      )}

                      {isSelected && <ArrowRight size={14} style={{ color: "var(--ink-2)" }} />}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer shortcuts helper */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 18px",
            borderTop: "1px solid var(--line)",
            background: "var(--bg-soft)",
            fontSize: 12,
            color: "var(--muted)",
          }}
        >
          <div style={{ display: "flex", gap: 14 }}>
            <span><kbd>↑↓</kbd> to navigate</span>
            <span><kbd>↵</kbd> to select</span>
            <span><kbd>esc</kbd> to close</span>
          </div>
          <span>FileFlow Productivity</span>
        </div>
      </div>
    </div>
  );
}
