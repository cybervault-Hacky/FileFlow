export interface SecurityProviderInfo {
  id: "email" | "google" | "github";
  name: string;
  connected: boolean;
  isPrimary: boolean;
}

export interface SecurityRecommendation {
  id: string;
  title: string;
  description: string;
  severity: "high" | "medium" | "low";
  actionUrl?: string;
  actionLabel?: string;
}

export interface DeletionRequestInfo {
  id: string;
  status: "pending" | "processing" | "completed" | "cancelled";
  reason: string;
  feedback?: string | null;
  requestedAt: string;
  scheduledPurgeAt: string;
}

export interface SecurityOverview {
  email: string;
  emailConfirmed: boolean;
  hasPassword: boolean;
  providers: SecurityProviderInfo[];
  recommendations: SecurityRecommendation[];
  pendingDeletionRequest: DeletionRequestInfo | null;
  blockedCount: number;
  sessionSupport: {
    canEnumerateSessions: boolean;
    note: string;
  };
  securityNotificationStatus: {
    enabled: boolean;
    note: string;
  };
}

export interface SecurityAuditEvent {
  id: string;
  eventType: string;
  description: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface AccountDataSummary {
  profile: {
    displayName: string | null;
    hasBio: boolean;
    hasAvatar: boolean;
    hasCover: boolean;
  };
  membership: {
    tier: string;
    status: string;
    periodEnd: string | null;
  };
  credits: {
    dailyRemaining: number;
    bonusBalance: number;
    totalAvailable: number;
  };
  processing: {
    totalOperations: number;
    localBytesTransformed: number;
    cloudStorageBytes: number;
  };
  sharing: {
    activeSharesCount: number;
    recipientDownloads: number;
  };
  workspace: {
    pinnedToolsCount: number;
    customSectionsCount: number;
  };
  community: {
    publishedWorkflowsCount: number;
    collectionsCount: number;
    bookmarksCount: number;
  };
}

export interface BlockedUserItem {
  userId: string;
  displayName: string;
  username: string | null;
  avatarId: string | null;
  avatarUrl: string | null;
}
