import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveUserBadgeIds } from "./badges";

export interface ReputationBreakdown {
  verificationPoints: number;
  resourcePoints: number;
  workflowPoints: number;
  contributionPoints: number;
  processingPoints: number;
  badgePoints: number;
}

export interface ReputationScore {
  score: number;
  level: number;
  title: string;
  badge: string;
  breakdown: ReputationBreakdown;
}

const REPUTATION_TIERS = [
  { min: 200, level: 5, title: "Master Creator", badge: "Master" },
  { min: 100, level: 4, title: "Power Creator", badge: "Pro" },
  { min: 50, level: 3, title: "Contributor", badge: "Active" },
  { min: 25, level: 2, levelTitle: "Explorer", title: "Explorer", badge: "Explorer" },
  { min: 0, level: 1, title: "Novice", badge: "Member" },
];

/**
 * Computes deterministic, authoritative creator reputation server-side.
 * Anti-abuse guarantees:
 * - Fixed point caps per category prevent spam farming.
 * - Reputation NEVER automatically grants the Verified Creator badge.
 * - Independent of raw follower counts or page views.
 * - Only server-verified, published content and completed operations count.
 */
export async function resolveUserReputation(
  admin: SupabaseClient,
  userId: string
): Promise<ReputationScore> {
  try {
    const [
      verificationRes,
      postsRes,
      historyRes,
      badges,
    ] = await Promise.all([
      admin
        .from("community_verifications")
        .select("id")
        .eq("user_id", userId)
        .eq("status", "approved")
        .maybeSingle(),
      admin
        .from("community_posts")
        .select("type")
        .eq("author_id", userId)
        .eq("status", "published")
        .limit(50),
      admin
        .from("file_history")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "completed"),
      resolveUserBadgeIds(admin, userId, null),
    ]);

    // 1. Verification points (+50 pts)
    const verificationPoints = verificationRes.data ? 50 : 0;

    // 2. Published Content points
    const posts = (postsRes.data ?? []) as Array<{ type: string }>;
    let resourceCount = 0;
    let workflowCount = 0;
    let discussionCount = 0;

    for (const p of posts) {
      if (p.type === "resource") resourceCount++;
      else if (p.type === "workflow") workflowCount++;
      else discussionCount++;
    }

    // Caps: max 10 resources (+150), max 10 workflows (+120), max 20 discussions (+100)
    const resourcePoints = Math.min(10, resourceCount) * 15;
    const workflowPoints = Math.min(10, workflowCount) * 12;
    const contributionPoints = Math.min(20, discussionCount) * 5;

    // 3. Genuine Processing points (+1 pt per 5 operations, capped at 50 pts)
    const completedOps = historyRes.count ?? 0;
    const processingPoints = Math.min(50, Math.floor(completedOps / 5));

    // 4. Achievement Badges (+10 pts per deterministic badge)
    const badgePoints = badges.filter((b) => b !== "verified_creator").length * 10;

    const score =
      verificationPoints +
      resourcePoints +
      workflowPoints +
      contributionPoints +
      processingPoints +
      badgePoints;

    const tier = REPUTATION_TIERS.find((t) => score >= t.min) ?? REPUTATION_TIERS[REPUTATION_TIERS.length - 1];

    return {
      score,
      level: tier.level,
      title: tier.title,
      badge: tier.badge,
      breakdown: {
        verificationPoints,
        resourcePoints,
        workflowPoints,
        contributionPoints,
        processingPoints,
        badgePoints,
      },
    };
  } catch {
    return {
      score: 0,
      level: 1,
      title: "Novice",
      badge: "Member",
      breakdown: {
        verificationPoints: 0,
        resourcePoints: 0,
        workflowPoints: 0,
        contributionPoints: 0,
        processingPoints: 0,
        badgePoints: 0,
      },
    };
  }
}
