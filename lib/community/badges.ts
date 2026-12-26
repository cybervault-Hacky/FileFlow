/**
 * Deterministic Profile Badges & Achievements
 *
 * All badges are calculated server-side from genuine database records.
 * No badges are fabricated or based on popularity scores.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isDeveloperEmail, isDeveloperUser } from "@/lib/membership/resolve";

export interface BadgeDef {
  id: string;
  label: string;
  category: "trust" | "tenure" | "contribution" | "mastery";
  description: string;
  color: string;
  bgColor: string;
}

export const BADGE_CATALOG: BadgeDef[] = [
  {
    id: "verified_creator",
    label: "Verified Creator",
    category: "trust",
    description: "Identity and creator trust verified by FileFlow human review.",
    color: "#245bff",
    bgColor: "rgba(36, 91, 255, 0.1)",
  },
  {
    id: "early_member",
    label: "Early Member",
    category: "tenure",
    description: "Joined FileFlow during early platform foundation.",
    color: "#d97706",
    bgColor: "rgba(217, 119, 6, 0.1)",
  },
  {
    id: "community_contributor",
    label: "Community Contributor",
    category: "contribution",
    description: "Published active resources or productivity tutorials in Community.",
    color: "#059669",
    bgColor: "rgba(5, 150, 105, 0.1)",
  },
  {
    id: "tool_expert",
    label: "Tool Expert",
    category: "mastery",
    description: "Completed 10 or more file transformations using FileFlow client tools.",
    color: "#2563eb",
    bgColor: "rgba(37, 99, 235, 0.1)",
  },
  {
    id: "workflow_publisher",
    label: "Workflow Publisher",
    category: "mastery",
    description: "Published public automation workflows to the Community showcase.",
    color: "#7c3aed",
    bgColor: "rgba(124, 58, 237, 0.1)",
  },
  {
    id: "resource_contributor",
    label: "Resource Contributor",
    category: "contribution",
    description: "Shared community resources with verified downloadable assets.",
    color: "#0284c7",
    bgColor: "rgba(2, 132, 199, 0.1)",
  },
];

export function badgeById(id: string): BadgeDef | null {
  return BADGE_CATALOG.find((b) => b.id === id) ?? null;
}

/**
 * Server-authoritative achievement resolver: queries real database rows
 * and returns the list of earned badge IDs.
 */
export async function resolveUserBadgeIds(
  admin: SupabaseClient,
  userId: string,
  userEmail?: string | null
): Promise<string[]> {
  const earned = new Set<string>();

  // Developer account has complete platform mastery & verification
  if (isDeveloperEmail(userEmail) || (await isDeveloperUser(admin, userId, userEmail))) {
    return BADGE_CATALOG.map((b) => b.id);
  }

  try {
    const [profileRes, verifRes, postRes, histRes, workflowRes, assetRes] = await Promise.all([
      admin.from("profiles").select("created_at").eq("id", userId).maybeSingle(),
      admin
        .from("community_verifications")
        .select("status")
        .eq("user_id", userId)
        .eq("status", "approved")
        .maybeSingle(),
      admin
        .from("community_posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", userId)
        .eq("status", "published"),
      admin
        .from("file_processing_history")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "completed"),
      admin
        .from("community_posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", userId)
        .eq("status", "published")
        .eq("type", "workflow"),
      admin
        .from("community_post_assets")
        .select("id, community_posts!inner(author_id, status)", { count: "exact", head: true })
        .eq("community_posts.author_id", userId)
        .eq("community_posts.status", "published"),
    ]);

    // 1. Verified Creator: authorized human approval
    if (verifRes.data && verifRes.data.status === "approved") {
      earned.add("verified_creator");
    }

    // 2. Early Member: registered before 2027
    if (profileRes.data?.created_at) {
      const joinYear = new Date(profileRes.data.created_at).getUTCFullYear();
      if (joinYear <= 2026) {
        earned.add("early_member");
      }
    }

    // 3. Community Contributor: >= 1 published post
    if ((postRes.count ?? 0) >= 1) {
      earned.add("community_contributor");
    }

    // 4. Tool Expert: >= 10 completed processing actions
    if ((histRes.count ?? 0) >= 10) {
      earned.add("tool_expert");
    }

    // 5. Workflow Publisher: >= 1 published workflow
    if ((workflowRes.count ?? 0) >= 1) {
      earned.add("workflow_publisher");
    }

    // 6. Resource Contributor: >= 1 published resource with assets
    if ((assetRes.count ?? 0) >= 1) {
      earned.add("resource_contributor");
    }
  } catch {
    /* fail-soft on database lookup */
  }

  return Array.from(earned);
}
