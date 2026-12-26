"use client";

import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Plus,
  Search,
  Pin,
  PinOff,
  Folder,
  Layers,
  FileImage,
  FileText,
  Zap,
  Sparkles,
  Workflow,
  Archive,
  Bookmark,
  ArrowUpRight,
  Clock,
  Trash2,
  Edit2,
  ChevronDown,
  ChevronUp,
  X,
  ExternalLink,
  Check,
  FolderPlus,
  FolderSync,
} from "lucide-react";
import { TOOLS, type Tool, type ToolSlug, formatBytes, toolBySlug } from "@/lib/tools";
import { useAuth } from "@/components/auth/AuthProvider";
import { useMembership } from "@/components/membership/useMembership";
import {
  WORKSPACE_ICONS,
  type WorkspaceSection,
  type WorkspaceItem,
  type WorkspaceIcon,
} from "@/lib/workspace/types";
import { fetchUserHistory, mapHistoryRow } from "@/lib/supabase/history";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { HistoryDisplay } from "@/lib/supabase/types";

const SECTION_ICON_COMPONENTS: Record<WorkspaceIcon, typeof Folder> = {
  folder: Folder,
  layers: Layers,
  image: FileImage,
  "file-text": FileText,
  zap: Zap,
  sparkles: Sparkles,
  workflow: Workflow,
  archive: Archive,
  bookmark: Bookmark,
};

export default function WorkspaceHome() {
  const { user } = useAuth();
  const membership = useMembership();

  // State
  const [pinnedSlugs, setPinnedSlugs] = useState<string[]>([]);
  const [sections, setSections] = useState<WorkspaceSection[]>([]);
  const [historyRows, setHistoryRows] = useState<HistoryDisplay[]>([]);
  const [bookmarkedTools, setBookmarkedTools] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  // Modals & UI controls
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [newSectionModalOpen, setNewSectionModalOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");
  const [newSectionIcon, setNewSectionIcon] = useState<WorkspaceIcon>("folder");
  const [sectionBusy, setSectionBusy] = useState(false);

  // Edit Section
  const [editingSection, setEditingSection] = useState<WorkspaceSection | null>(null);
  const [editSectionName, setEditSectionName] = useState("");
  const [editSectionIcon, setEditSectionIcon] = useState<WorkspaceIcon>("folder");

  // Add Item to Section
  const [addToSectionTarget, setAddToSectionTarget] = useState<WorkspaceSection | null>(null);

  // Load pinned tools
  const loadPinned = useCallback(async () => {
    try {
      const res = await fetch("/api/workspace/pinned", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.pinned)) setPinnedSlugs(data.pinned);
      }
    } catch {
      /* safe */
    }
  }, []);

  // Load custom sections
  const loadSections = useCallback(async () => {
    try {
      const res = await fetch("/api/workspace/sections", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.sections)) setSections(data.sections);
      }
    } catch {
      /* safe */
    }
  }, []);

  // Load recent processing history
  const loadHistory = useCallback(async () => {
    const client = getSupabaseBrowserClient();
    if (!client || !user) return;
    try {
      const data = await fetchUserHistory(client, user.id, 6);
      setHistoryRows(data.map(mapHistoryRow));
    } catch {
      /* safe */
    }
  }, [user]);

  // Load bookmarked tools
  const loadBookmarks = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch("/api/bookmarks?type=tool", { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.bookmarks)) {
          setBookmarkedTools(new Set(data.bookmarks.map((b: { itemId: string }) => b.itemId)));
        }
      }
    } catch {
      /* safe */
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    Promise.all([loadPinned(), loadSections(), loadHistory(), loadBookmarks()]).finally(() => {
      setLoading(false);
    });
  }, [loadPinned, loadSections, loadHistory, loadBookmarks]);

  // Pin tool action
  const handleTogglePin = async (slug: string) => {
    const isPinned = pinnedSlugs.includes(slug);
    const nextPinned = isPinned ? pinnedSlugs.filter((s) => s !== slug) : [...pinnedSlugs, slug];
    setPinnedSlugs(nextPinned);

    try {
      if (isPinned) {
        await fetch(`/api/workspace/pinned?toolSlug=${slug}`, {
          method: "DELETE",
          credentials: "same-origin",
        });
      } else {
        await fetch("/api/workspace/pinned", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ toolSlug: slug }),
        });
      }
    } catch {
      /* safe */
    }
  };

  // Reorder pinned tools
  const handleMovePinned = async (slug: string, direction: "left" | "right") => {
    const idx = pinnedSlugs.indexOf(slug);
    if (idx === -1) return;
    const targetIdx = direction === "left" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= pinnedSlugs.length) return;

    const next = [...pinnedSlugs];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setPinnedSlugs(next);

    try {
      await fetch("/api/workspace/pinned", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ toolSlugs: next }),
      });
    } catch {
      /* safe */
    }
  };

  // Create section
  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionName.trim()) return;
    setSectionBusy(true);

    try {
      const res = await fetch("/api/workspace/sections", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newSectionName.trim(), icon: newSectionIcon }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.section) {
          setSections((prev) => [...prev, data.section]);
          setNewSectionName("");
          setNewSectionModalOpen(false);
        }
      }
    } finally {
      setSectionBusy(false);
    }
  };

  // Update section (rename / icon)
  const handleUpdateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection || !editSectionName.trim()) return;
    setSectionBusy(true);

    try {
      const res = await fetch(`/api/workspace/sections/${editingSection.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editSectionName.trim(), icon: editSectionIcon }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.section) {
          setSections((prev) =>
            prev.map((s) => (s.id === editingSection.id ? data.section : s))
          );
          setEditingSection(null);
        }
      }
    } finally {
      setSectionBusy(false);
    }
  };

  // Delete section
  const handleDeleteSection = async (id: string) => {
    if (!window.confirm("Delete this workspace section? Items inside will not be deleted.")) return;
    setSections((prev) => prev.filter((s) => s.id !== id));

    try {
      await fetch(`/api/workspace/sections/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
    } catch {
      /* safe */
    }
  };

  // Reorder section
  const handleMoveSection = async (id: string, direction: "up" | "down") => {
    const idx = sections.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sections.length) return;

    const next = [...sections];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setSections(next);

    try {
      await fetch("/api/workspace/sections", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sectionIds: next.map((s) => s.id) }),
      });
    } catch {
      /* safe */
    }
  };

  // Add tool item to section
  const handleAddToolToSection = async (sectionId: string, tool: Tool) => {
    const section = sections.find((s) => s.id === sectionId);
    if (!section) return;

    const exists = section.items.some((i) => i.toolSlug === tool.slug);
    if (exists) return;

    const newItem: WorkspaceItem = {
      id: `tool-${tool.slug}-${Date.now()}`,
      type: "tool",
      title: tool.title,
      url: `/app/tools/${tool.slug}`,
      description: tool.short,
      category: tool.category,
      toolSlug: tool.slug,
      addedAt: new Date().toISOString(),
    };

    const nextItems = [...section.items, newItem];
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, items: nextItems } : s))
    );

    try {
      await fetch(`/api/workspace/sections/${sectionId}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: nextItems }),
      });
    } catch {
      /* safe */
    }
  };

  // Remove item from section
  const handleRemoveItemFromSection = async (sectionId: string, itemId: string) => {
    const section = sections.find((s) => s.id === sectionId);
    if (!section) return;

    const nextItems = section.items.filter((i) => i.id !== itemId);
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, items: nextItems } : s))
    );

    try {
      await fetch(`/api/workspace/sections/${sectionId}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: nextItems }),
      });
    } catch {
      /* safe */
    }
  };

  // Filter tools and sections based on search query
  const q = searchQuery.trim().toLowerCase();

  const filteredPinnedTools = useMemo(() => {
    const pinnedTools = pinnedSlugs.map((slug) => toolBySlug(slug));
    if (!q) return pinnedTools;
    return pinnedTools.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
    );
  }, [pinnedSlugs, q]);

  const filteredSections = useMemo(() => {
    if (!q) return sections;
    return sections.filter((s) => {
      const matchName = s.name.toLowerCase().includes(q);
      const matchItems = s.items.some((i) => i.title.toLowerCase().includes(q));
      return matchName || matchItems;
    });
  }, [sections, q]);

  return (
    <main style={{ padding: "clamp(20px, 3.2vw, 44px)", maxWidth: 1280, marginInline: "auto" }}>
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.33, 1, 0.68, 1] }}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: "var(--bg-soft)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--blue)",
              }}
            >
              <Briefcase size={20} />
            </span>
            <h1 className="font-display" style={{ fontSize: "clamp(24px, 3vw, 32px)", fontWeight: 750, letterSpacing: "-0.025em", margin: 0 }}>
              My Workspace
            </h1>
          </div>
          <p style={{ fontSize: 14.5, color: "var(--muted)", margin: "4px 0 0", letterSpacing: "-0.01em" }}>
            Your personal productivity hub — pin essential tools, create project sections, and access recent runs.
          </p>
        </div>

        {/* Action Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 14px",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--surface)",
              minWidth: 220,
            }}
          >
            <Search size={15} style={{ color: "var(--muted)", flexShrink: 0 }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search workspace tools & sections…"
              aria-label="Search workspace"
              style={{ border: "none", outline: "none", background: "transparent", fontSize: 13.5, width: "100%", color: "var(--ink)" }}
            />
          </label>

          <button
            type="button"
            onClick={() => setNewSectionModalOpen(true)}
            className="btn btn-ghost"
            style={{ padding: "10px 16px", fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <FolderPlus size={15} /> New Section
          </button>

          <button
            type="button"
            onClick={() => setPinModalOpen(true)}
            className="btn btn-dark"
            style={{ padding: "10px 18px", fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Pin size={15} /> Pin Tools
          </button>
        </div>
      </motion.div>

      {/* Pinned Tools Section */}
      <section style={{ marginTop: 32 }} aria-label="Pinned tools">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.015em", margin: 0 }}>
              Pinned Tools
              {pinnedSlugs.length > 0 && (
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", marginLeft: 8 }}>
                  ({filteredPinnedTools.length})
                </span>
              )}
            </h2>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "2px 0 0" }}>
              Frequently launched tools available for one-click browser-local execution.
            </p>
          </div>

          {pinnedSlugs.length > 0 && (
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              style={{ fontSize: 12.5, fontWeight: 650, color: "var(--blue)", background: "none", border: "none", cursor: "pointer" }}
            >
              Manage Pinned
            </button>
          )}
        </div>

        {pinnedSlugs.length === 0 ? (
          <div
            style={{
              padding: "36px 20px",
              borderRadius: 20,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              textAlign: "center",
            }}
          >
            <Pin size={30} style={{ margin: "0 auto 10px", opacity: 0.35, color: "var(--blue)" }} />
            <div style={{ fontSize: 14.5, fontWeight: 650, color: "var(--ink)" }}>No tools pinned yet</div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4, maxWidth: 440, marginInline: "auto" }}>
              Pin your most frequently used tools here for fast access. They’ll stay synced across sessions and devices.
            </div>
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              className="btn btn-dark"
              style={{ marginTop: 16, padding: "8px 18px", fontSize: 13 }}
            >
              Pin Tools Now
            </button>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))",
              gap: 14,
            }}
          >
            {filteredPinnedTools.map((tool, idx) => (
              <div
                key={tool.slug}
                style={{
                  position: "relative",
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: 18,
                  padding: "16px 18px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  transition: "border-color 0.2s, transform 0.2s",
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      style={{
                        display: "inline-flex",
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        background: `${tool.accent}14`,
                        color: tool.accent,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <FolderSync size={18} />
                    </span>

                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMovePinned(tool.slug, "left")}
                        title="Move left"
                        aria-label={`Move ${tool.title} left`}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 4,
                          cursor: idx === 0 ? "default" : "pointer",
                          opacity: idx === 0 ? 0.3 : 0.7,
                        }}
                      >
                        <ChevronDown size={14} style={{ transform: "rotate(90deg)" }} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === filteredPinnedTools.length - 1}
                        onClick={() => handleMovePinned(tool.slug, "right")}
                        title="Move right"
                        aria-label={`Move ${tool.title} right`}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 4,
                          cursor: idx === filteredPinnedTools.length - 1 ? "default" : "pointer",
                          opacity: idx === filteredPinnedTools.length - 1 ? 0.3 : 0.7,
                        }}
                      >
                        <ChevronUp size={14} style={{ transform: "rotate(90deg)" }} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(tool.slug)}
                        title="Unpin tool"
                        aria-label={`Unpin ${tool.title}`}
                        style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
                      >
                        <PinOff size={14} />
                      </button>
                    </div>
                  </div>

                  <h3 style={{ fontSize: 15.5, fontWeight: 700, margin: "12px 0 4px", letterSpacing: "-0.01em" }}>
                    {tool.title}
                  </h3>
                  <p style={{ fontSize: 12, color: "var(--muted)", margin: 0, lineHeight: 1.4 }}>
                    {tool.short}
                  </p>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
                  <span style={{ fontSize: 11, fontWeight: 650, color: "var(--faint)" }}>{tool.formats}</span>
                  <Link
                    href={`/app/tools/${tool.slug}`}
                    className="btn btn-ghost"
                    style={{ padding: "4px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    Open <ArrowUpRight size={13} />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Custom Project Sections Grid */}
      <section style={{ marginTop: 44 }} aria-label="Workspace sections">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div>
            <h2 className="font-display" style={{ fontSize: 19, fontWeight: 720, letterSpacing: "-0.015em", margin: 0 }}>
              Custom Workspace Sections
              {sections.length > 0 && (
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", marginLeft: 8 }}>
                  ({filteredSections.length})
                </span>
              )}
            </h2>
            <p style={{ fontSize: 13, color: "var(--muted)", margin: "2px 0 0" }}>
              Organize tools, workflows, and project resources into private custom categories.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setNewSectionModalOpen(true)}
            className="btn btn-ghost"
            style={{ padding: "7px 14px", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Plus size={14} /> Add Section
          </button>
        </div>

        {sections.length === 0 ? (
          <div
            style={{
              padding: "40px 20px",
              borderRadius: 22,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              textAlign: "center",
            }}
          >
            <FolderPlus size={32} style={{ margin: "0 auto 12px", opacity: 0.35, color: "var(--blue)" }} />
            <div style={{ fontSize: 15, fontWeight: 650, color: "var(--ink)" }}>No custom sections created yet</div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4, maxWidth: 460, marginInline: "auto" }}>
              Create custom sections like &ldquo;PDF Operations&rdquo;, &ldquo;Social Batching&rdquo;, or &ldquo;Client Assets&rdquo; to group your preferred utilities together.
            </div>
            <button
              type="button"
              onClick={() => setNewSectionModalOpen(true)}
              className="btn btn-dark"
              style={{ marginTop: 18, padding: "9px 20px", fontSize: 13.5 }}
            >
              Create Your First Section
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 18 }}>
            {filteredSections.map((sec, secIdx) => {
              const IconComponent =
                SECTION_ICON_COMPONENTS[sec.icon as WorkspaceIcon] || Folder;

              return (
                <div
                  key={sec.id}
                  style={{
                    background: "var(--surface)",
                    border: "1px solid var(--line)",
                    borderRadius: 20,
                    padding: 22,
                  }}
                >
                  {/* Section Header */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 10,
                          background: "var(--bg-soft)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "var(--ink)",
                        }}
                      >
                        <IconComponent size={16} />
                      </span>
                      <h3 style={{ fontSize: 16.5, fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>
                        {sec.name}
                      </h3>
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--muted)" }}>
                        · {sec.items.length} item{sec.items.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        disabled={secIdx === 0}
                        onClick={() => handleMoveSection(sec.id, "up")}
                        title="Move section up"
                        aria-label={`Move ${sec.name} up`}
                        style={{ background: "none", border: "none", padding: 4, cursor: secIdx === 0 ? "default" : "pointer", opacity: secIdx === 0 ? 0.3 : 0.7 }}
                      >
                        <ChevronUp size={15} />
                      </button>
                      <button
                        type="button"
                        disabled={secIdx === filteredSections.length - 1}
                        onClick={() => handleMoveSection(sec.id, "down")}
                        title="Move section down"
                        aria-label={`Move ${sec.name} down`}
                        style={{ background: "none", border: "none", padding: 4, cursor: secIdx === filteredSections.length - 1 ? "default" : "pointer", opacity: secIdx === filteredSections.length - 1 ? 0.3 : 0.7 }}
                      >
                        <ChevronDown size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSection(sec);
                          setEditSectionName(sec.name);
                          setEditSectionIcon((sec.icon as WorkspaceIcon) || "folder");
                        }}
                        title="Edit section"
                        aria-label={`Edit ${sec.name}`}
                        style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
                      >
                        <Edit2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSection(sec.id)}
                        title="Delete section"
                        aria-label={`Delete ${sec.name}`}
                        style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
                      >
                        <Trash2 size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddToSectionTarget(sec)}
                        className="btn btn-ghost"
                        style={{ padding: "5px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Plus size={13} /> Add Tool
                      </button>
                    </div>
                  </div>

                  {/* Section Items */}
                  {sec.items.length === 0 ? (
                    <div style={{ marginTop: 14, padding: "20px 14px", borderRadius: 12, background: "var(--bg-soft)", textAlign: "center", color: "var(--muted)", fontSize: 12.5 }}>
                      This section has no items. Click &ldquo;Add Tool&rdquo; above to attach utilities to this project group.
                    </div>
                  ) : (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 240px), 1fr))",
                        gap: 10,
                        marginTop: 14,
                      }}
                    >
                      {sec.items.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "10px 14px",
                            borderRadius: 12,
                            background: "var(--bg-soft)",
                            border: "1px solid var(--line)",
                          }}
                        >
                          <Link
                            href={item.url}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              textDecoration: "none",
                              color: "inherit",
                              flex: 1,
                              minWidth: 0,
                            }}
                          >
                            <span
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 8,
                                background: "var(--surface)",
                                border: "1px solid var(--line)",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "var(--blue)",
                                flexShrink: 0,
                              }}
                            >
                              <FolderSync size={14} />
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {item.title}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {item.category || "Tool"}
                              </div>
                            </div>
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleRemoveItemFromSection(sec.id, item.id)}
                            title="Remove item"
                            aria-label={`Remove ${item.title}`}
                            style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick Access Grid: Recent History & Saved Shortcuts */}
      <section style={{ marginTop: 44 }} aria-label="Quick access">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))", gap: 18 }}>
          {/* Recent Runs */}
          <div
            style={{
              padding: 22,
              borderRadius: 20,
              background: "var(--surface)",
              border: "1px solid var(--line)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Clock size={16} style={{ color: "var(--blue)" }} />
                <h3 style={{ fontSize: 15.5, fontWeight: 700, margin: 0 }}>Recent Processing Runs</h3>
              </div>
              <Link href="/app/activity" style={{ fontSize: 12.5, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
                All Activity →
              </Link>
            </div>

            {historyRows.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--muted)", margin: "16px 0 0", textAlign: "center", padding: 20 }}>
                No completed file tasks yet. Run any tool to populate recent activity.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 8 }}>
                {historyRows.slice(0, 4).map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "8px 12px",
                      borderRadius: 10,
                      background: "var(--bg-soft)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 620, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {r.outputName}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>
                        {r.toolTitle} · {r.dateLabel}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 650, padding: "2px 8px", borderRadius: 999, background: "#e6f6ef", color: "#0b7a52" }}>
                      {r.statusLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Productivity Shortcuts Card */}
          <div
            style={{
              padding: 22,
              borderRadius: 20,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <Zap size={16} style={{ color: "#d97706" }} />
                <h3 style={{ fontSize: 15.5, fontWeight: 700, margin: 0 }}>Workspace Productivity</h3>
              </div>
              <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
                Use global hotkeys to navigate rapidly across FileFlow without leaving the keyboard.
              </p>

              <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span style={{ color: "var(--ink-2)" }}>Command Palette</span>
                  <kbd style={{ padding: "2px 6px", borderRadius: 4, background: "var(--bg-soft)", border: "1px solid var(--line)", fontSize: 11 }}>⌘K</kbd>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span style={{ color: "var(--ink-2)" }}>Shortcuts Reference</span>
                  <kbd style={{ padding: "2px 6px", borderRadius: 4, background: "var(--bg-soft)", border: "1px solid var(--line)", fontSize: 11 }}>?</kbd>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span style={{ color: "var(--ink-2)" }}>Customize Dashboard</span>
                  <kbd style={{ padding: "2px 6px", borderRadius: 4, background: "var(--bg-soft)", border: "1px solid var(--line)", fontSize: 11 }}>⌘⇧E</kbd>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("fileflow:open-shortcuts-help"))}
                className="btn btn-ghost"
                style={{ padding: "8px 14px", fontSize: 12.5 }}
              >
                View All Hotkeys
              </button>
              <Link
                href="/app/settings#shortcuts"
                className="btn btn-ghost"
                style={{ padding: "8px 14px", fontSize: 12.5, textDecoration: "none" }}
              >
                Customize Shortcuts
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* MODAL: Pin Tools Picker */}
      <AnimatePresence>
        {pinModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pin Tools to Workspace"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              background: "rgba(10, 12, 16, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setPinModalOpen(false);
            }}
          >
            <div
              style={{
                width: "min(560px, 100%)",
                maxHeight: "min(620px, 85dvh)",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 22,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 22px", borderBottom: "1px solid var(--line)" }}>
                <div>
                  <h3 style={{ fontSize: 16.5, fontWeight: 700, margin: 0 }}>Pin Tools to Workspace</h3>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "2px 0 0" }}>Select tools for quick top-level access.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", padding: 4 }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: "12px 22px" }}>
                <div style={{ display: "grid", gap: 8 }}>
                  {TOOLS.map((tool) => {
                    const isPinned = pinnedSlugs.includes(tool.slug);
                    return (
                      <div
                        key={tool.slug}
                        onClick={() => void handleTogglePin(tool.slug)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "10px 14px",
                          borderRadius: 12,
                          background: isPinned ? "var(--bg-soft)" : "transparent",
                          border: "1px solid var(--line)",
                          cursor: "pointer",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 650 }}>{tool.title}</div>
                          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{tool.short} · {tool.category}</div>
                        </div>

                        <span
                          style={{
                            padding: "4px 10px",
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 650,
                            background: isPinned ? "var(--blue)" : "var(--surface)",
                            color: isPinned ? "#fff" : "var(--muted)",
                            border: isPinned ? "none" : "1px solid var(--line)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {isPinned ? <Check size={12} /> : null}
                          {isPinned ? "Pinned" : "Pin"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ padding: "14px 22px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", background: "var(--bg-soft)" }}>
                <button
                  type="button"
                  onClick={() => setPinModalOpen(false)}
                  className="btn btn-dark"
                  style={{ padding: "8px 20px", fontSize: 13 }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: New Section */}
      <AnimatePresence>
        {newSectionModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Create New Workspace Section"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              background: "rgba(10, 12, 16, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setNewSectionModalOpen(false);
            }}
          >
            <form
              onSubmit={handleCreateSection}
              style={{
                width: "min(460px, 100%)",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 22,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 22px", borderBottom: "1px solid var(--line)" }}>
                <h3 style={{ fontSize: 16.5, fontWeight: 700, margin: 0 }}>Create Custom Section</h3>
                <button
                  type="button"
                  onClick={() => setNewSectionModalOpen(false)}
                  style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", padding: 4 }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ padding: "18px 22px", display: "grid", gap: 14 }}>
                <div>
                  <label htmlFor="new-section-name" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                    Section Name
                  </label>
                  <input
                    id="new-section-name"
                    type="text"
                    required
                    maxLength={50}
                    value={newSectionName}
                    onChange={(e) => setNewSectionName(e.target.value)}
                    placeholder="e.g. Daily PDF Operations"
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: 12,
                      border: "1px solid var(--line)",
                      background: "var(--bg)",
                      fontSize: 13.5,
                      color: "var(--ink)",
                      outline: "none",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                    Icon
                  </label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {WORKSPACE_ICONS.map((iconKey) => {
                      const IconComp = SECTION_ICON_COMPONENTS[iconKey];
                      const selected = newSectionIcon === iconKey;
                      return (
                        <button
                          key={iconKey}
                          type="button"
                          onClick={() => setNewSectionIcon(iconKey)}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            border: selected ? "2px solid var(--blue)" : "1px solid var(--line)",
                            background: selected ? "var(--bg-soft)" : "var(--surface)",
                            color: selected ? "var(--blue)" : "var(--ink-2)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                        >
                          <IconComp size={16} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div style={{ padding: "14px 22px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", gap: 10, background: "var(--bg-soft)" }}>
                <button
                  type="button"
                  onClick={() => setNewSectionModalOpen(false)}
                  className="btn btn-ghost"
                  style={{ padding: "8px 16px", fontSize: 13 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sectionBusy || !newSectionName.trim()}
                  className="btn btn-dark"
                  style={{ padding: "8px 20px", fontSize: 13 }}
                >
                  {sectionBusy ? "Creating…" : "Create Section"}
                </button>
              </div>
            </form>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Edit Section */}
      <AnimatePresence>
        {editingSection && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Workspace Section"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              background: "rgba(10, 12, 16, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setEditingSection(null);
            }}
          >
            <form
              onSubmit={handleUpdateSection}
              style={{
                width: "min(460px, 100%)",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 22,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 22px", borderBottom: "1px solid var(--line)" }}>
                <h3 style={{ fontSize: 16.5, fontWeight: 700, margin: 0 }}>Edit Section</h3>
                <button
                  type="button"
                  onClick={() => setEditingSection(null)}
                  style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", padding: 4 }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ padding: "18px 22px", display: "grid", gap: 14 }}>
                <div>
                  <label htmlFor="edit-section-name" style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 6 }}>
                    Section Name
                  </label>
                  <input
                    id="edit-section-name"
                    type="text"
                    required
                    maxLength={50}
                    value={editSectionName}
                    onChange={(e) => setEditSectionName(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "10px 14px",
                      borderRadius: 12,
                      border: "1px solid var(--line)",
                      background: "var(--bg)",
                      fontSize: 13.5,
                      color: "var(--ink)",
                      outline: "none",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 650, marginBottom: 8 }}>
                    Icon
                  </label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {WORKSPACE_ICONS.map((iconKey) => {
                      const IconComp = SECTION_ICON_COMPONENTS[iconKey];
                      const selected = editSectionIcon === iconKey;
                      return (
                        <button
                          key={iconKey}
                          type="button"
                          onClick={() => setEditSectionIcon(iconKey)}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 10,
                            border: selected ? "2px solid var(--blue)" : "1px solid var(--line)",
                            background: selected ? "var(--bg-soft)" : "var(--surface)",
                            color: selected ? "var(--blue)" : "var(--ink-2)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                          }}
                        >
                          <IconComp size={16} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div style={{ padding: "14px 22px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", gap: 10, background: "var(--bg-soft)" }}>
                <button
                  type="button"
                  onClick={() => setEditingSection(null)}
                  className="btn btn-ghost"
                  style={{ padding: "8px 16px", fontSize: 13 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sectionBusy || !editSectionName.trim()}
                  className="btn btn-dark"
                  style={{ padding: "8px 20px", fontSize: 13 }}
                >
                  {sectionBusy ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: Add Tool to Section */}
      <AnimatePresence>
        {addToSectionTarget && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Add Tool to ${addToSectionTarget.name}`}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              background: "rgba(10, 12, 16, 0.65)",
              backdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setAddToSectionTarget(null);
            }}
          >
            <div
              style={{
                width: "min(520px, 100%)",
                maxHeight: "min(600px, 85dvh)",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 22,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "0 32px 70px rgba(0,0,0,0.28)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 22px", borderBottom: "1px solid var(--line)" }}>
                <div>
                  <h3 style={{ fontSize: 16.5, fontWeight: 700, margin: 0 }}>Add Tool to {addToSectionTarget.name}</h3>
                  <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "2px 0 0" }}>Attach a tool to this project section.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddToSectionTarget(null)}
                  style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", padding: 4 }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: "12px 22px" }}>
                <div style={{ display: "grid", gap: 8 }}>
                  {TOOLS.map((tool) => {
                    const alreadyIn = addToSectionTarget.items.some((i) => i.toolSlug === tool.slug);
                    return (
                      <div
                        key={tool.slug}
                        onClick={() => {
                          if (!alreadyIn) {
                            void handleAddToolToSection(addToSectionTarget.id, tool);
                            setAddToSectionTarget(null);
                          }
                        }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          padding: "10px 14px",
                          borderRadius: 12,
                          background: alreadyIn ? "var(--bg-soft)" : "transparent",
                          border: "1px solid var(--line)",
                          cursor: alreadyIn ? "default" : "pointer",
                          opacity: alreadyIn ? 0.6 : 1,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 650 }}>{tool.title}</div>
                          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{tool.short} · {tool.category}</div>
                        </div>

                        <span
                          style={{
                            padding: "4px 10px",
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 650,
                            background: alreadyIn ? "var(--bg-soft)" : "var(--blue)",
                            color: alreadyIn ? "var(--muted)" : "#fff",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          {alreadyIn ? "Added" : "Add"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ padding: "12px 22px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "flex-end", background: "var(--bg-soft)" }}>
                <button
                  type="button"
                  onClick={() => setAddToSectionTarget(null)}
                  className="btn btn-ghost"
                  style={{ padding: "8px 18px", fontSize: 13 }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </main>
  );
}
