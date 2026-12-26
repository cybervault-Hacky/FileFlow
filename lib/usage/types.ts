import type { ToolSlug } from "@/lib/tools";

export type UsageTimeRange = "today" | "7d" | "30d" | "all";

export interface StorageCategoryBreakdown {
  id: "shares" | "community" | "profile" | "local";
  label: string;
  bytes: number;
  count: number;
  description: string;
  isCloud: boolean;
}

export interface StorageSummary {
  categories: StorageCategoryBreakdown[];
  totalCloudBytes: number;
  limitBytes: number | null; // null = unlimited
  percentUsed: number | null; // null if unlimited
  tierName: string;
}

export interface ProcessingSummary {
  range: UsageTimeRange;
  totalOperations: number;
  completedOperations: number;
  failedOperations: number;
  totalBytesTransformed: number;
  topTools: Array<{
    slug: ToolSlug;
    title: string;
    category: string;
    count: number;
  }>;
}

export interface SharingSummary {
  activeSharesCount: number;
  expiredSharesCount: number;
  revokedSharesCount: number;
  totalRecipientDownloads: number;
  totalViews: number;
  totalSharedBytes: number;
}

export interface CreditCenterSummary {
  dailyGranted: number;
  dailyConsumedToday: number;
  dailyRemaining: number;
  bonusBalance: number;
  totalAvailable: number;
  nextResetAt: string | null;
  recentTransactions: Array<{
    id: string;
    bucket: "daily" | "bonus";
    delta: number;
    reason: string;
    toolType: string | null;
    createdAt: string;
  }>;
}

export interface MembershipSummary {
  tier: "free" | "pro" | "team" | "developer";
  title: string;
  status: string;
  periodEnd: string | null;
  dailyOperationsLimit: number | null;
  storageLimitBytes: number | null;
  features: string[];
}

export interface FullUsageSummaryResponse {
  storage: StorageSummary;
  membership: MembershipSummary;
  credits: CreditCenterSummary;
  processing: ProcessingSummary;
  sharing: SharingSummary;
}

export const TIER_STORAGE_LIMITS: Record<string, number | null> = {
  free: 100 * 1024 * 1024, // 100 MB
  pro: 5 * 1024 * 1024 * 1024, // 5 GB
  team: 25 * 1024 * 1024 * 1024, // 25 GB
  developer: null, // Unlimited
};
