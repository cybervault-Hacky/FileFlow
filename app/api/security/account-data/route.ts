import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDeveloperUser, resolveIdentityTier } from "@/lib/membership/resolve";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { createCreditStore } from "@/lib/credits/store";
import type { AccountDataSummary } from "@/lib/security/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/security/account-data
 * Transparently summarizes all metadata FileFlow stores for the user,
 * emphasizing that browser-local processed files are NEVER stored on FileFlow servers (0 B footprint).
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  // 1. Profile metadata
  const { data: profile } = await admin
    .from("profiles")
    .select("display_name, bio, avatar_id, avatar_url, cover_url")
    .eq("id", user.id)
    .maybeSingle();

  // 2. Membership
  const isDev = await isDeveloperUser(admin, user.id, user.email).catch(() => false);
  const rawTier = isDev ? "developer" : await resolveIdentityTier(admin, user.id, user.email).catch(() => "free");
  const payStore = createSupabasePaymentStore(admin);
  const entitlement = await payStore.getEntitlement(user.id).catch(() => null);

  // 3. Credits
  let dailyRemaining = 20;
  let bonusBalance = 0;
  let totalAvailable = 20;
  try {
    const cs = await createCreditStore(admin).status(user.id);
    dailyRemaining = cs.daily_remaining ?? 20;
    bonusBalance = cs.bonus_balance ?? 0;
    totalAvailable = dailyRemaining + bonusBalance;
  } catch {}

  // 4. File processing history
  const { data: histRows } = await admin
    .from("file_history")
    .select("file_size_before")
    .eq("user_id", user.id);

  let totalOperations = 0;
  let localBytesTransformed = 0;
  for (const r of histRows ?? []) {
    totalOperations++;
    localBytesTransformed += Number(r.file_size_before ?? 0);
  }

  // 5. File shares
  const { data: shareRows } = await admin
    .from("file_shares")
    .select("size_bytes, download_count, status")
    .eq("sender_id", user.id);

  let activeSharesCount = 0;
  let recipientDownloads = 0;
  let cloudStorageBytes = 0;
  for (const s of shareRows ?? []) {
    if (s.status === "active") {
      activeSharesCount++;
      cloudStorageBytes += Number(s.size_bytes ?? 0);
    }
    recipientDownloads += Number(s.download_count ?? 0);
  }

  // 6. Workspace & Tools
  const [{ count: pinnedCount }, { count: sectionsCount }] = await Promise.all([
    admin.from("user_pinned_tools").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    admin.from("user_workspace_sections").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);

  // 7. Community & Saved
  const [{ count: workflowCount }, { count: collectionCount }, { count: bookmarkCount }] = await Promise.all([
    admin.from("community_posts").select("id", { count: "exact", head: true }).eq("author_id", user.id).eq("type", "workflow"),
    admin.from("community_collections").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
    admin.from("user_bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);

  const summary: AccountDataSummary = {
    profile: {
      displayName: profile?.display_name ?? null,
      hasBio: Boolean(profile?.bio && profile.bio.trim().length > 0),
      hasAvatar: Boolean(profile?.avatar_url || (profile?.avatar_id && profile.avatar_id !== "free-default")),
      hasCover: Boolean(profile?.cover_url),
    },
    membership: {
      tier: rawTier,
      status: isDev ? "lifetime_active" : entitlement?.status ?? "active",
      periodEnd: entitlement?.current_period_end ?? null,
    },
    credits: {
      dailyRemaining,
      bonusBalance,
      totalAvailable,
    },
    processing: {
      totalOperations,
      localBytesTransformed,
      cloudStorageBytes, // Only active private shares consume cloud bytes; browser ops are 0 B
    },
    sharing: {
      activeSharesCount,
      recipientDownloads,
    },
    workspace: {
      pinnedToolsCount: pinnedCount ?? 0,
      customSectionsCount: sectionsCount ?? 0,
    },
    community: {
      publishedWorkflowsCount: workflowCount ?? 0,
      collectionsCount: collectionCount ?? 0,
      bookmarksCount: bookmarkCount ?? 0,
    },
  };

  return NextResponse.json({
    summary,
    privacyGuarantee:
      "Client-side processing privacy guarantee: Files converted, compressed, or edited with FileFlow browser utilities run 100% locally on your machine via WebAssembly and Canvas engines. FileFlow servers never inspect, retain, or store these files (0 B cloud storage footprint).",
  });
}
