import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type {
  SecurityOverview,
  SecurityProviderInfo,
  SecurityRecommendation,
  DeletionRequestInfo,
} from "@/lib/security/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/security/overview
 * Returns authoritative security status, authentication methods, active deletion requests,
 * and genuine security recommendations without fabricated scores.
 */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "security_not_configured" }, { status: 503 });

  const email = user.email ?? "";
  const emailConfirmed = Boolean(user.email_confirmed_at);

  // Derive providers from user app_metadata and identities
  const identities = user.identities ?? [];
  const identityProviders = new Set<string>();
  for (const id of identities) {
    if (id.provider) identityProviders.add(id.provider.toLowerCase());
  }

  const hasEmailIdentity = identityProviders.has("email") || user.app_metadata?.provider === "email";
  const hasGoogleIdentity = identityProviders.has("google") || user.app_metadata?.provider === "google";
  const hasGithubIdentity = identityProviders.has("github") || user.app_metadata?.provider === "github";

  const providers: SecurityProviderInfo[] = [
    {
      id: "email",
      name: "Email & Password",
      connected: hasEmailIdentity,
      isPrimary: user.app_metadata?.provider === "email" || !hasGoogleIdentity,
    },
    {
      id: "google",
      name: "Google OAuth",
      connected: hasGoogleIdentity,
      isPrimary: user.app_metadata?.provider === "google",
    },
  ];

  if (hasGithubIdentity) {
    providers.push({
      id: "github",
      name: "GitHub OAuth",
      connected: true,
      isPrimary: user.app_metadata?.provider === "github",
    });
  }

  // Query active deletion request
  const { data: delRow } = await admin
    .from("account_deletion_requests")
    .select("id, status, reason, feedback, requested_at, scheduled_purge_at")
    .eq("user_id", user.id)
    .eq("status", "pending")
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const pendingDeletionRequest: DeletionRequestInfo | null = delRow
    ? {
        id: delRow.id,
        status: delRow.status as "pending",
        reason: delRow.reason,
        feedback: delRow.feedback,
        requestedAt: delRow.requested_at,
        scheduledPurgeAt: delRow.scheduled_purge_at,
      }
    : null;

  // Query blocked users count
  const { count: blockedCount } = await admin
    .from("blocks")
    .select("blocked_id", { count: "exact", head: true })
    .eq("blocker_id", user.id);

  // Generate genuine security recommendations based strictly on actual account state
  const recommendations: SecurityRecommendation[] = [];

  if (!emailConfirmed) {
    recommendations.push({
      id: "rec_email_verify",
      title: "Confirm your email address",
      description: "Your email address is unconfirmed. Confirm it to ensure reliable account recovery and billing receipts.",
      severity: "high",
      actionUrl: "/app/settings#security",
      actionLabel: "Verify Email",
    });
  }

  if (!hasEmailIdentity && (hasGoogleIdentity || hasGithubIdentity)) {
    recommendations.push({
      id: "rec_password_setup",
      title: "Set up account password",
      description: "You currently sign in exclusively via OAuth. Adding a direct password gives you an alternate recovery method.",
      severity: "medium",
      actionUrl: "/app/settings#security",
      actionLabel: "Add Password",
    });
  }

  if (providers.filter((p) => p.connected).length === 1 && hasEmailIdentity) {
    recommendations.push({
      id: "rec_oauth_link",
      title: "Single authentication method",
      description: "You have one authentication method configured. Consider connecting Google OAuth for faster one-click access.",
      severity: "low",
      actionUrl: "/app/settings#security",
      actionLabel: "View Options",
    });
  }

  const response: SecurityOverview = {
    email,
    emailConfirmed,
    hasPassword: hasEmailIdentity,
    providers,
    recommendations,
    pendingDeletionRequest,
    blockedCount: blockedCount ?? 0,
    sessionSupport: {
      canEnumerateSessions: false,
      note: "Supabase client sessions operate via browser-managed JWTs. In accordance with FileFlow's zero-fabrication policy, arbitrary multi-device hardware fingerprints are not simulated. You can globally invalidate all active session tokens with one click.",
    },
    securityNotificationStatus: {
      enabled: true,
      note: "Security notifications (password changes, account access, deletion requests) are strictly enforced and cannot be silenced.",
    },
  };

  return NextResponse.json(response);
}
