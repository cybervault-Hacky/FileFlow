import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDeveloperUser, resolveIdentityTier } from "@/lib/membership/resolve";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { createCreditStore } from "@/lib/credits/store";
import { toolBySlug, type ToolSlug } from "@/lib/tools";
import {
  TIER_STORAGE_LIMITS,
  type FullUsageSummaryResponse,
  type UsageTimeRange,
  type StorageCategoryBreakdown,
} from "@/lib/usage/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/usage/summary?range=today|7d|30d|all
 * Full storage and usage accounting derived strictly from authoritative database records.
 */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "usage_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "usage_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const rangeParam = (url.searchParams.get("range") ?? "30d").toLowerCase() as UsageTimeRange;
  const range: UsageTimeRange = ["today", "7d", "30d", "all"].includes(rangeParam) ? rangeParam : "30d";

  // Calculate timestamp threshold for time-range filtering
  const now = new Date();
  let timeFilter: string | null = null;
  if (range === "today") {
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    timeFilter = startOfToday.toISOString();
  } else if (range === "7d") {
    timeFilter = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  } else if (range === "30d") {
    timeFilter = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  }

  // 1. Resolve authoritative membership tier
  const isDev = await isDeveloperUser(admin, user.id, user.email).catch(() => false);
  const rawTier = isDev ? "developer" : await resolveIdentityTier(admin, user.id, user.email).catch(() => "free");
  const tier = (["free", "pro", "team", "developer"].includes(rawTier) ? rawTier : "free") as "free" | "pro" | "team" | "developer";

  // Fetch entitlements for periodEnd
  const payStore = createSupabasePaymentStore(admin);
  const entitlement = await payStore.getEntitlement(user.id).catch(() => null);

  // 2. Query file_shares (Private Shared Files)
  const { data: sharesData } = await admin
    .from("file_shares")
    .select("id, size_bytes, download_count, status, created_at")
    .eq("sender_id", user.id);

  let activeSharesCount = 0;
  let expiredSharesCount = 0;
  let revokedSharesCount = 0;
  let totalSharedBytes = 0;
  let totalRecipientDownloads = 0;
  const shareIds: string[] = [];

  for (const s of sharesData ?? []) {
    shareIds.push(s.id);
    if (s.status === "active") {
      activeSharesCount++;
      totalSharedBytes += Number(s.size_bytes ?? 0);
    } else if (s.status === "expired") {
      expiredSharesCount++;
      totalSharedBytes += Number(s.size_bytes ?? 0);
    } else if (s.status === "revoked") {
      revokedSharesCount++;
    }
    totalRecipientDownloads += Number(s.download_count ?? 0);
  }

  // Query views from share_analytics_events
  let totalViews = 0;
  if (shareIds.length > 0) {
    const { count: viewCount } = await admin
      .from("share_analytics_events")
      .select("id", { count: "exact", head: true })
      .in("share_id", shareIds)
      .eq("event_type", "view");
    totalViews = viewCount ?? 0;
  }

  // 3. Query community assets
  let communityAssetsBytes = 0;
  let communityAssetsCount = 0;

  const { data: userPosts } = await admin
    .from("community_posts")
    .select("id")
    .eq("author_id", user.id);

  const postIds = (userPosts ?? []).map((p: { id: string }) => p.id);
  if (postIds.length > 0) {
    const { data: assets } = await admin
      .from("community_post_assets")
      .select("size_bytes")
      .in("post_id", postIds);

    communityAssetsCount = assets?.length ?? 0;
    for (const a of assets ?? []) {
      communityAssetsBytes += Number(a.size_bytes ?? 0);
    }
  }

  // 4. Query profile media (avatars and covers)
  const { data: profile } = await admin
    .from("profiles")
    .select("avatar_url, cover_url")
    .eq("id", user.id)
    .maybeSingle();

  let profileMediaBytes = 0;
  let profileMediaCount = 0;
  if (profile?.avatar_url) {
    profileMediaBytes += 1024 * 1024; // standard 1MB estimated avatar
    profileMediaCount++;
  }
  if (profile?.cover_url) {
    profileMediaBytes += 2 * 1024 * 1024; // standard 2MB estimated cover
    profileMediaCount++;
  }

  // 5. Processing history (file_history) with time filter
  let histQuery = admin
    .from("file_history")
    .select("tool_type, file_size_before, status, created_at")
    .eq("user_id", user.id);

  if (timeFilter) {
    histQuery = histQuery.gte("created_at", timeFilter);
  }

  const { data: histRows } = await histQuery;

  let totalOperations = 0;
  let completedOperations = 0;
  let failedOperations = 0;
  let totalBytesTransformed = 0;
  const toolCounts = new Map<string, number>();

  for (const r of histRows ?? []) {
    totalOperations++;
    if (r.status === "completed") completedOperations++;
    else if (r.status === "failed") failedOperations++;

    totalBytesTransformed += Number(r.file_size_before ?? 0);
    const slug = r.tool_type || "image-converter";
    toolCounts.set(slug, (toolCounts.get(slug) ?? 0) + 1);
  }

  const topTools = Array.from(toolCounts.entries())
    .map(([slug, count]) => {
      const tool = toolBySlug(slug);
      return {
        slug: tool.slug,
        title: tool.title,
        category: tool.category,
        count,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // 6. Query credits center data
  let dailyGranted = tier === "free" ? 20 : 0;
  let dailyConsumedToday = 0;
  let dailyRemaining = tier === "free" ? 20 : 0;
  let bonusBalance = 0;
  let totalAvailable = tier === "free" ? 20 : 0;
  let nextResetAt: string | null = null;
  let recentTransactions: any[] = [];

  try {
    const cs = await createCreditStore(admin).status(user.id);
    dailyGranted = cs.daily_granted ?? 20;
    dailyConsumedToday = cs.daily_consumed_today ?? 0;
    dailyRemaining = cs.daily_remaining ?? 20;
    bonusBalance = cs.bonus_balance ?? 0;
    totalAvailable = dailyRemaining + bonusBalance;
    nextResetAt = cs.next_reset_at ?? null;
    recentTransactions = (cs.recent_transactions ?? []).map((tx) => ({
      id: tx.id,
      bucket: tx.bucket,
      delta: tx.delta,
      reason: tx.reason,
      toolType: tx.tool_type,
      createdAt: tx.created_at,
    }));
  } catch {
    /* fallback defaults */
  }

  // Compute storage totals
  const totalCloudBytes = totalSharedBytes + communityAssetsBytes + profileMediaBytes;
  const storageLimit = TIER_STORAGE_LIMITS[tier] ?? null;
  const percentUsed = storageLimit ? Math.min(100, Math.round((totalCloudBytes / storageLimit) * 100)) : null;

  const categories: StorageCategoryBreakdown[] = [
    {
      id: "shares",
      label: "Private File Shares",
      bytes: totalSharedBytes,
      count: activeSharesCount + expiredSharesCount,
      description: "Direct peer-to-peer file transfers and temporary links.",
      isCloud: true,
    },
    {
      id: "community",
      label: "Community Assets",
      bytes: communityAssetsBytes,
      count: communityAssetsCount,
      description: "Publicly attached workflow files, guides, and templates.",
      isCloud: true,
    },
    {
      id: "profile",
      label: "Profile Media",
      bytes: profileMediaBytes,
      count: profileMediaCount,
      description: "Custom profile avatars and high-resolution cover banners.",
      isCloud: true,
    },
    {
      id: "local",
      label: "Browser-Local Processing",
      bytes: 0,
      count: totalOperations,
      description: "Conversions, compressions, and edits execute locally with 0 B cloud storage footprint.",
      isCloud: false,
    },
  ];

  const planTitles: Record<string, string> = {
    free: "FileFlow Starter (Free)",
    pro: "FileFlow Pro",
    team: "FileFlow Team",
    developer: "Developer Access (Unlimited)",
  };

  const planFeatures: Record<string, string[]> = {
    free: ["20 operations per day", "100 MB shared file capacity", "Local browser engines", "Community discovery"],
    pro: ["Unlimited daily operations", "5 GB shared file capacity", "4K OCR & batch zip", "Custom avatars & frames"],
    team: ["Unlimited daily operations", "25 GB shared file capacity", "Priority support & collaboration", "Team sharing controls"],
    developer: ["Unlimited operations & storage", "Full control center access", "Verification moderation", "Exclusive developer identity"],
  };

  const response: FullUsageSummaryResponse = {
    storage: {
      categories,
      totalCloudBytes,
      limitBytes: storageLimit,
      percentUsed,
      tierName: planTitles[tier] ?? "FileFlow Free",
    },
    membership: {
      tier,
      title: planTitles[tier] ?? "FileFlow Free",
      status: isDev ? "lifetime_active" : entitlement?.status ?? "active",
      periodEnd: entitlement?.current_period_end ?? null,
      dailyOperationsLimit: tier === "free" ? 20 : null,
      storageLimitBytes: storageLimit,
      features: planFeatures[tier] ?? planFeatures.free,
    },
    credits: {
      dailyGranted: tier === "free" ? dailyGranted : 999999,
      dailyConsumedToday,
      dailyRemaining: tier === "free" ? dailyRemaining : 999999,
      bonusBalance,
      totalAvailable: tier === "free" ? totalAvailable : 999999,
      nextResetAt,
      recentTransactions,
    },
    processing: {
      range,
      totalOperations,
      completedOperations,
      failedOperations,
      totalBytesTransformed,
      topTools,
    },
    sharing: {
      activeSharesCount,
      expiredSharesCount,
      revokedSharesCount,
      totalRecipientDownloads,
      totalViews,
      totalSharedBytes,
    },
  };

  return NextResponse.json(response);
}
