export type DashboardWidgetId =
  | "onboarding_progress"
  | "operations_today"
  | "credit_balance"
  | "membership_tier"
  | "usage_summary"
  | "recent_history"
  | "favorite_tools"
  | "pinned_tools"
  | "recent_workflows"
  | "saved_collections"
  | "community_activity"
  | "notifications_preview"
  | "storage_sharing";

export type WidgetSize = "half" | "full";

export interface DashboardWidgetConfig {
  id: DashboardWidgetId;
  visible: boolean;
  size: WidgetSize;
  order: number;
}

export interface DashboardWidgetMeta {
  id: DashboardWidgetId;
  title: string;
  description: string;
  defaultSize: WidgetSize;
  defaultVisible: boolean;
  category: "metrics" | "tools" | "content" | "activity";
}

export const WIDGET_REGISTRY: Record<DashboardWidgetId, DashboardWidgetMeta> = {
  onboarding_progress: {
    id: "onboarding_progress",
    title: "Onboarding Checklist",
    description: "Interactive onboarding milestones, completion percentage, and quick actions.",
    defaultSize: "half",
    defaultVisible: true,
    category: "metrics",
  },
  operations_today: {
    id: "operations_today",
    title: "Today's Operations",
    description: "Daily file processing limits, usage counters, and remaining runs.",
    defaultSize: "half",
    defaultVisible: true,
    category: "metrics",
  },
  credit_balance: {
    id: "credit_balance",
    title: "Credit Balance",
    description: "Remaining daily credits and bonus rollover balance for heavy jobs.",
    defaultSize: "half",
    defaultVisible: true,
    category: "metrics",
  },
  membership_tier: {
    id: "membership_tier",
    title: "Membership Tier",
    description: "Active plan tier, perks, renewal status, and upgrade shortcuts.",
    defaultSize: "half",
    defaultVisible: true,
    category: "metrics",
  },
  recent_history: {
    id: "recent_history",
    title: "Recent Processing History",
    description: "Latest file transformations, outputs, metadata, and deletion.",
    defaultSize: "full",
    defaultVisible: true,
    category: "activity",
  },
  favorite_tools: {
    id: "favorite_tools",
    title: "Favorite Tools",
    description: "Utilities bookmarked for quick browser-local execution.",
    defaultSize: "half",
    defaultVisible: true,
    category: "tools",
  },
  pinned_tools: {
    id: "pinned_tools",
    title: "Pinned Workspace Tools",
    description: "Tools pinned in your personal workspace for direct access.",
    defaultSize: "half",
    defaultVisible: true,
    category: "tools",
  },
  recent_workflows: {
    id: "recent_workflows",
    title: "Recent Workflows",
    description: "Automated multi-step pipelines and community workflow templates.",
    defaultSize: "half",
    defaultVisible: true,
    category: "tools",
  },
  saved_collections: {
    id: "saved_collections",
    title: "Saved Collections",
    description: "Custom bookmark collections and project asset groupings.",
    defaultSize: "half",
    defaultVisible: true,
    category: "content",
  },
  community_activity: {
    id: "community_activity",
    title: "Community Activity",
    description: "Trending creator workflows, resources, and community highlights.",
    defaultSize: "half",
    defaultVisible: true,
    category: "content",
  },
  notifications_preview: {
    id: "notifications_preview",
    title: "Notifications Preview",
    description: "Recent alerts across social, sharing, security, and community.",
    defaultSize: "half",
    defaultVisible: true,
    category: "activity",
  },
  storage_sharing: {
    id: "storage_sharing",
    title: "Storage & Sharing Overview",
    description: "Active file shares, recipient download stats, and analytics links.",
    defaultSize: "half",
    defaultVisible: true,
    category: "activity",
  },
  usage_summary: {
    id: "usage_summary",
    title: "Storage & Usage Summary",
    description: "Cloud storage capacity, daily operations allowances, and privacy metrics.",
    defaultSize: "half",
    defaultVisible: true,
    category: "metrics",
  },
};

export const VALID_WIDGET_IDS = Object.keys(WIDGET_REGISTRY) as DashboardWidgetId[];

export const DEFAULT_DASHBOARD_LAYOUT: DashboardWidgetConfig[] = [
  { id: "onboarding_progress", visible: true, size: "half", order: 0 },
  { id: "operations_today", visible: true, size: "half", order: 1 },
  { id: "credit_balance", visible: true, size: "half", order: 2 },
  { id: "membership_tier", visible: true, size: "half", order: 3 },
  { id: "usage_summary", visible: true, size: "half", order: 4 },
  { id: "pinned_tools", visible: true, size: "half", order: 5 },
  { id: "favorite_tools", visible: true, size: "half", order: 6 },
  { id: "recent_workflows", visible: true, size: "half", order: 7 },
  { id: "notifications_preview", visible: true, size: "half", order: 8 },
  { id: "saved_collections", visible: true, size: "half", order: 9 },
  { id: "storage_sharing", visible: true, size: "half", order: 10 },
  { id: "community_activity", visible: true, size: "half", order: 11 },
  { id: "recent_history", visible: true, size: "full", order: 12 },
];

/**
 * Reconciles an incoming or saved layout against the current registry:
 * - Drops obsolete widget IDs.
 * - Appends any newly supported widgets not in the saved layout.
 * - Ensures valid boolean visibility and sizes ("half" | "full").
 * - Normalizes order indices sequentially.
 */
export function reconcileDashboardLayout(
  savedWidgets: unknown
): DashboardWidgetConfig[] {
  if (!Array.isArray(savedWidgets)) {
    return [...DEFAULT_DASHBOARD_LAYOUT];
  }

  const result: DashboardWidgetConfig[] = [];
  const seenIds = new Set<DashboardWidgetId>();

  for (const item of savedWidgets) {
    if (!item || typeof item !== "object") continue;
    const rawId = (item as { id?: string }).id;
    if (!rawId || !VALID_WIDGET_IDS.includes(rawId as DashboardWidgetId)) continue;
    const id = rawId as DashboardWidgetId;
    if (seenIds.has(id)) continue;

    seenIds.add(id);
    const visible = typeof (item as { visible?: boolean }).visible === "boolean"
      ? Boolean((item as { visible?: boolean }).visible)
      : WIDGET_REGISTRY[id].defaultVisible;
    const size: WidgetSize =
      (item as { size?: string }).size === "full" ? "full" : "half";

    result.push({
      id,
      visible,
      size,
      order: result.length,
    });
  }

  // Append any missing widgets from the registry with default settings
  for (const def of DEFAULT_DASHBOARD_LAYOUT) {
    if (!seenIds.has(def.id)) {
      result.push({
        id: def.id,
        visible: def.visible,
        size: def.size,
        order: result.length,
      });
      seenIds.add(def.id);
    }
  }

  return result.map((w, idx) => ({ ...w, order: idx }));
}
