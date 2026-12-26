"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Zap,
  Sparkles,
  CreditCard,
  Clock,
  Bookmark,
  Pin,
  Workflow,
  Folder,
  Users,
  Bell,
  Share2,
  Eye,
  EyeOff,
  ChevronUp,
  ChevronDown,
  Maximize2,
  Minimize2,
  Trash2,
  ArrowRight,
  ArrowUpRight,
  FileText,
  FileImage,
  CheckCircle2,
  Layers,
  FolderSync,
} from "lucide-react";
import AnimatedNumber from "@/components/animations/AnimatedNumber";
import MembershipBadge from "@/components/membership/MembershipBadge";
import type { DashboardWidgetConfig, DashboardWidgetId } from "@/lib/dashboard/types";
import { WIDGET_REGISTRY } from "@/lib/dashboard/types";
import { TOOLS, formatBytes, toolBySlug, type Tool } from "@/lib/tools";
import type { HistoryDisplay } from "@/lib/supabase/types";
import type { UsageStatusInfo } from "@/lib/usage/client";
import type { CreditStatusInfo } from "@/lib/credits/client";
import type { ShareAnalyticsSummary } from "@/app/api/shares/analytics/route";
import { OnboardingWidget } from "@/components/onboarding/OnboardingWidget";
import { UsageWidget } from "@/components/usage/UsageWidget";

interface DashboardWidgetsProps {
  layout: DashboardWidgetConfig[];
  editMode: boolean;
  onMoveWidget: (id: DashboardWidgetId, direction: "up" | "down") => void;
  onToggleSize: (id: DashboardWidgetId) => void;
  onToggleVisibility: (id: DashboardWidgetId) => void;
  // Data props
  usage: UsageStatusInfo | null;
  credits: CreditStatusInfo | null;
  membershipTier: string;
  historyRows: HistoryDisplay[];
  histLoading: boolean;
  onDeleteHistoryRow: (id: string) => void;
  deletingHistoryId: string | null;
  pinnedTools: Tool[];
  favoriteTools: Tool[];
  collections: Array<{ id: string; title: string; coverPreset: string; itemCount: number }>;
  notifications: Array<{ id: string; title: string; category: string; createdAt: string }>;
  sharingSummary: ShareAnalyticsSummary | null;
}

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  Ready: { bg: "#e6f6ef", fg: "#0b7a52" },
  Processing: { bg: "#eef2ff", fg: "#245bff" },
  Preview: { bg: "#fdf3e0", fg: "#9a6a0a" },
  Failed: { bg: "#fdeceb", fg: "#b3261e" },
};

export default function DashboardWidgets({
  layout,
  editMode,
  onMoveWidget,
  onToggleSize,
  onToggleVisibility,
  usage,
  credits,
  membershipTier,
  historyRows,
  histLoading,
  onDeleteHistoryRow,
  deletingHistoryId,
  pinnedTools,
  favoriteTools,
  collections,
  notifications,
  sharingSummary,
}: DashboardWidgetsProps) {
  // Render edit controls header for a widget when in Edit Mode
  const renderEditControls = (widget: DashboardWidgetConfig, idx: number) => {
    if (!editMode) return null;
    const meta = WIDGET_REGISTRY[widget.id];

    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 12px",
          background: "var(--bg-soft)",
          borderBottom: "1px solid var(--line)",
          borderRadius: "18px 18px 0 0",
          fontSize: 12,
          fontWeight: 650,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "var(--blue)" }}>●</span>
          <span>{meta?.title ?? widget.id}</span>
          <span style={{ fontSize: 10.5, color: "var(--muted)", textTransform: "uppercase" }}>
            ({widget.size === "full" ? "2-Col Full" : "1-Col"})
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            disabled={idx === 0}
            onClick={() => onMoveWidget(widget.id, "up")}
            title="Move Up"
            aria-label={`Move ${meta?.title} up`}
            style={{ background: "none", border: "none", padding: 4, cursor: idx === 0 ? "default" : "pointer", opacity: idx === 0 ? 0.3 : 0.8 }}
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            disabled={idx === layout.length - 1}
            onClick={() => onMoveWidget(widget.id, "down")}
            title="Move Down"
            aria-label={`Move ${meta?.title} down`}
            style={{ background: "none", border: "none", padding: 4, cursor: idx === layout.length - 1 ? "default" : "pointer", opacity: idx === layout.length - 1 ? 0.3 : 0.8 }}
          >
            <ChevronDown size={14} />
          </button>
          <button
            type="button"
            onClick={() => onToggleSize(widget.id)}
            title={widget.size === "full" ? "Make Half Width" : "Make Full Width"}
            aria-label={`Toggle size for ${meta?.title}`}
            style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "var(--muted)" }}
          >
            {widget.size === "full" ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility(widget.id)}
            title="Hide Widget"
            aria-label={`Hide ${meta?.title}`}
            style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: "#b3261e" }}
          >
            <EyeOff size={13} />
          </button>
        </div>
      </div>
    );
  };

  // 0. Onboarding Progress Widget
  const renderOnboardingProgress = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <OnboardingWidget forceShow={editMode} />
    </div>
  );

  // Usage Summary Widget
  const renderUsageSummary = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <UsageWidget />
    </div>
  );

  // 1. Operations Today Widget
  const renderOperationsToday = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Today’s Operations
            </span>
            <Zap size={16} style={{ color: "var(--blue)" }} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6, letterSpacing: "-0.02em" }}>
            {usage ? (
              usage.dailyLimit === null ? (
                <span>Unlimited</span>
              ) : (
                <span>
                  <AnimatedNumber value={usage.usedToday} />
                  <span style={{ fontSize: 14, fontWeight: 500, color: "var(--muted)" }}> / {usage.dailyLimit}</span>
                </span>
              )
            ) : (
              <span>—</span>
            )}
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
            {membershipTier !== "free" ? "Unlimited Pro local executions" : `${usage?.remaining ?? 20} operations remaining`}
          </p>
        </div>
        <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <a href="#upload" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
            Start new task <ArrowRight size={12} />
          </a>
        </div>
      </div>
    </div>
  );

  // 2. Credit Balance Widget
  const renderCreditBalance = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Credit Balance
            </span>
            <Sparkles size={16} style={{ color: "#d97706" }} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6, letterSpacing: "-0.02em" }}>
            {membershipTier === "developer" ? (
              "Unlimited"
            ) : credits ? (
              <AnimatedNumber value={credits.dailyRemaining + credits.bonusBalance} />
            ) : (
              "—"
            )}
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
            {membershipTier === "developer" ? "Developer tier bypass enabled" : "Usable on heavy batch jobs"}
          </p>
        </div>
        <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <Link href="/app/settings#redeem" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
            Redeem credits <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );

  // 3. Membership Tier Widget
  const renderMembershipTier = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Membership Tier
            </span>
            <CreditCard size={16} style={{ color: "#059669" }} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
            <span style={{ fontSize: 18, fontWeight: 800, textTransform: "capitalize" }}>
              {membershipTier === "developer" ? "Developer Access" : membershipTier === "pro" ? "FileFlow Pro" : "Free Plan"}
            </span>
            <MembershipBadge tier={membershipTier as any} size="sm" />
          </div>
          <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--muted)" }}>
            {membershipTier === "free" ? "Upgrade for unlimited operations" : "Priority processing active"}
          </p>
        </div>
        <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <Link href={membershipTier === "free" ? "/app/checkout" : "/app/settings#membership"} style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}>
            {membershipTier === "free" ? "Upgrade now" : "Manage plan"} <ArrowRight size={12} />
          </Link>
        </div>
      </div>
    </div>
  );

  // 4. Pinned Tools Widget
  const renderPinnedTools = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Pin size={16} style={{ color: "var(--blue)" }} />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Pinned Workspace Tools</h3>
            </div>
            <Link href="/app/workspace" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
              Manage →
            </Link>
          </div>

          {pinnedTools.length === 0 ? (
            <div style={{ padding: "18px 10px", textAlign: "center", color: "var(--muted)", fontSize: 12.5 }}>
              No tools pinned yet. Pin frequently used utilities from My Workspace.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8 }}>
              {pinnedTools.slice(0, 4).map((tool) => (
                <Link
                  key={tool.slug}
                  href={`/app/tools/${tool.slug}`}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: "var(--bg-soft)",
                    border: "1px solid var(--line)",
                    textDecoration: "none",
                    color: "inherit",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {tool.title}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>{tool.category}</div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // 5. Favorite Tools Widget
  const renderFavoriteTools = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Bookmark size={16} style={{ color: "#059669" }} />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Favorite Tools</h3>
            </div>
            <Link href="/app/saved?type=tool" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
              All Saved →
            </Link>
          </div>

          {favoriteTools.length === 0 ? (
            <div style={{ padding: "18px 10px", textAlign: "center", color: "var(--muted)", fontSize: 12.5 }}>
              No favorite tools bookmarked yet. Click the bookmark icon on any tool card.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8 }}>
              {favoriteTools.slice(0, 4).map((tool) => (
                <Link
                  key={tool.slug}
                  href={`/app/tools/${tool.slug}`}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: "var(--bg-soft)",
                    border: "1px solid var(--line)",
                    textDecoration: "none",
                    color: "inherit",
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {tool.title}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>{tool.chip}</div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // 6. Recent Workflows Widget
  const renderRecentWorkflows = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Workflow size={16} style={{ color: "#d97706" }} />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Workflows & Pipelines</h3>
            </div>
            <Link href="/app/tools/workflow-builder" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
              Builder →
            </Link>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
            Chain browser image engines into saved multi-step pipelines with automated batch progress.
          </p>
        </div>

        <div style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <Link
            href="/app/tools/workflow-builder"
            className="btn btn-ghost"
            style={{ padding: "6px 12px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            Launch Workflow Builder <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>
    </div>
  );

  // 7. Notifications Preview Widget
  const renderNotificationsPreview = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Bell size={16} style={{ color: "#8b5cf6" }} />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Notifications Preview</h3>
            </div>
            <Link href="/app/notifications" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
              Inbox →
            </Link>
          </div>

          {notifications.length === 0 ? (
            <div style={{ padding: "18px 10px", textAlign: "center", color: "var(--muted)", fontSize: 12.5 }}>
              You&rsquo;re all caught up! No unread notifications.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {notifications.slice(0, 3).map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 10,
                    background: "var(--bg-soft)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {n.title}
                  </div>
                  <span style={{ fontSize: 10.5, color: "var(--muted)", textTransform: "capitalize" }}>
                    {n.category}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // 8. Saved Collections Widget
  const renderSavedCollections = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Folder size={16} style={{ color: "var(--blue)" }} />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Saved Collections</h3>
            </div>
            <Link href="/app/saved" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
              Saved Hub →
            </Link>
          </div>

          {collections.length === 0 ? (
            <div style={{ padding: "18px 10px", textAlign: "center", color: "var(--muted)", fontSize: 12.5 }}>
              No custom collections yet. Organize bookmarks from Saved Items.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8 }}>
              {collections.slice(0, 4).map((col) => (
                <Link
                  key={col.id}
                  href={`/app/saved?collectionId=${col.id}`}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: "var(--bg-soft)",
                    border: "1px solid var(--line)",
                    textDecoration: "none",
                    color: "inherit",
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 650, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {col.title}
                  </div>
                  <div style={{ fontSize: 10.5, color: "var(--muted)", marginTop: 2 }}>{col.itemCount} items</div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // 9. Storage & Sharing Overview Widget
  const renderStorageSharing = (widget: DashboardWidgetConfig, idx: number) => {
    const totalDownloads = sharingSummary?.totalDownloads ?? 0;
    const totalViews = sharingSummary?.totalViews ?? 0;
    const activeCount = sharingSummary?.sharesBreakdown.filter((s) => s.status === "active").length ?? 0;

    return (
      <div
        key={widget.id}
        style={{
          gridColumn: widget.size === "full" ? "1 / -1" : undefined,
          borderRadius: 20,
          background: "var(--surface)",
          border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {renderEditControls(widget, idx)}
        <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Share2 size={16} style={{ color: "var(--blue)" }} />
                <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Storage & Sharing</h3>
              </div>
              <Link href="/app/chat" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
                Chat Shares →
              </Link>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, textAlign: "center" }}>
              <div style={{ padding: "10px", borderRadius: 12, background: "var(--bg-soft)" }}>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{activeCount}</div>
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>Active Shares</div>
              </div>
              <div style={{ padding: "10px", borderRadius: 12, background: "var(--bg-soft)" }}>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{totalDownloads}</div>
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>Downloads</div>
              </div>
              <div style={{ padding: "10px", borderRadius: 12, background: "var(--bg-soft)" }}>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{totalViews}</div>
                <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>Views</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // 10. Community Activity Widget
  const renderCommunityActivity = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      style={{
        gridColumn: widget.size === "full" ? "1 / -1" : undefined,
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "18px 22px", flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={16} style={{ color: "var(--blue)" }} />
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Creator Community</h3>
            </div>
            <Link href="/app/community" style={{ fontSize: 12, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
              Explore →
            </Link>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
            Discover productivity workflows and presets published by creators, or share your own resources.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--line)" }}>
          <Link href="/app/community" className="btn btn-ghost" style={{ padding: "6px 12px", fontSize: 12 }}>
            Explore Workflows
          </Link>
          <Link href="/app/community/creators" className="btn btn-ghost" style={{ padding: "6px 12px", fontSize: 12 }}>
            Creators
          </Link>
        </div>
      </div>
    </div>
  );

  // 11. Recent History Table Widget
  const renderRecentHistory = (widget: DashboardWidgetConfig, idx: number) => (
    <div
      key={widget.id}
      id="recent"
      style={{
        gridColumn: "1 / -1", // Full table spans entire row
        borderRadius: 20,
        background: "var(--surface)",
        border: editMode ? "2px dashed var(--blue)" : "1px solid var(--line)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {renderEditControls(widget, idx)}
      <div style={{ padding: "20px 22px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 16.5, fontWeight: 720, margin: 0, letterSpacing: "-0.015em" }}>
              Recent Processing History
              {historyRows.length > 0 && (
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)", marginLeft: 8 }}>
                  ({historyRows.length})
                </span>
              )}
            </h3>
            <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "2px 0 0" }}>
              Browser-local processing records. Raw files are never stored or transmitted to the cloud.
            </p>
          </div>
          <Link href="/app/activity" style={{ fontSize: 12.5, fontWeight: 650, color: "var(--blue)", textDecoration: "none" }}>
            Unified Activity Timeline →
          </Link>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 500 }}>
            <thead>
              <tr style={{ textAlign: "left", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--faint)", borderBottom: "1px solid var(--line)" }}>
                <th style={{ padding: "10px 14px", fontWeight: 650 }}>File</th>
                <th style={{ padding: "10px 12px", fontWeight: 650 }}>Tool</th>
                <th style={{ padding: "10px 12px", fontWeight: 650 }}>Date</th>
                <th style={{ padding: "10px 12px", fontWeight: 650 }}>Status</th>
                <th style={{ padding: "10px 14px", fontWeight: 650, textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {histLoading ? (
                <tr>
                  <td colSpan={5} style={{ padding: "20px 14px", fontSize: 13, color: "var(--muted)" }}>
                    Loading recent history…
                  </td>
                </tr>
              ) : historyRows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: "28px 14px", textAlign: "center", color: "var(--muted)", fontSize: 13 }}>
                    No completed file operations recorded yet.
                  </td>
                </tr>
              ) : (
                historyRows.map((r) => {
                  const st = STATUS_STYLE[r.statusLabel] ?? STATUS_STYLE.Ready;
                  const meta = [
                    (r.outputFormat || r.inputFormat || "").toUpperCase() || null,
                    r.sizeAfter != null ? formatBytes(r.sizeAfter) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <tr key={r.id} style={{ borderTop: "1px solid var(--line)" }}>
                      <td style={{ padding: "12px 14px" }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ width: 30, height: 30, borderRadius: 8, background: "var(--bg-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: r.isPdf ? "#E5484D" : "var(--blue)", flexShrink: 0 }}>
                            {r.isPdf ? <FileText size={15} /> : <FileImage size={15} />}
                          </span>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 13, fontWeight: 620, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 280 }}>
                              {r.outputName}
                            </span>
                            <span style={{ fontSize: 11, color: "var(--muted)" }}>{meta}</span>
                          </span>
                        </span>
                      </td>
                      <td style={{ padding: "12px 12px", fontSize: 12.5, color: "var(--ink-2)" }}>{r.toolTitle}</td>
                      <td style={{ padding: "12px 12px", fontSize: 12.5, color: "var(--muted)", whiteSpace: "nowrap" }}>{r.dateLabel}</td>
                      <td style={{ padding: "12px 12px" }}>
                        <span style={{ fontSize: 11, fontWeight: 650, background: st.bg, color: st.fg, padding: "3px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>
                          {r.statusLabel}
                        </span>
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right" }}>
                        <button
                          type="button"
                          aria-label={`Delete ${r.outputName}`}
                          disabled={deletingHistoryId === r.id}
                          onClick={() => onDeleteHistoryRow(r.id)}
                          style={{ width: 28, height: 28, borderRadius: 999, border: "1px solid var(--line)", background: "var(--surface)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--muted)", cursor: "pointer" }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  // Map each widget ID to its renderer
  const widgetRenderers: Record<
    DashboardWidgetId,
    (w: DashboardWidgetConfig, idx: number) => React.ReactNode
  > = {
    onboarding_progress: renderOnboardingProgress,
    operations_today: renderOperationsToday,
    credit_balance: renderCreditBalance,
    membership_tier: renderMembershipTier,
    usage_summary: renderUsageSummary,
    pinned_tools: renderPinnedTools,
    favorite_tools: renderFavoriteTools,
    recent_workflows: renderRecentWorkflows,
    notifications_preview: renderNotificationsPreview,
    saved_collections: renderSavedCollections,
    storage_sharing: renderStorageSharing,
    community_activity: renderCommunityActivity,
    recent_history: renderRecentHistory,
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
        gap: 16,
        marginTop: 22,
        alignItems: "stretch",
      }}
    >
      {layout
        .filter((w) => w.visible || editMode)
        .map((w, idx) => {
          const renderer = widgetRenderers[w.id];
          if (!renderer) return null;
          return renderer(w, idx);
        })}
    </div>
  );
}
