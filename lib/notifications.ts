/**
 * Server-only notification writer. Notifications are created only from
 * real, server-verified events (friend requests, messages, shares,
 * referral rewards). Fire-and-forget by design: a failed notification
 * insert must never break the underlying action — callers await but
 * ignore failures (all errors are swallowed here).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type NotificationCategory =
  | "community"
  | "friends"
  | "chat"
  | "sharing"
  | "membership"
  | "account"
  | "security";

export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "friend_removed"
  | "message"
  | "file_shared"
  | "share_revoked"
  | "share_downloaded"
  | "referral_completed"
  | "profile_updated"
  | "avatar_updated"
  // Community (Phase C)
  | "follower_new"
  | "follow_request"
  | "follow_request_accepted"
  | "post_liked"
  | "following_post_published"
  | "verification_received"
  | "verification_approved"
  | "verification_rejected"
  | "verification_revoked"
  | "verification_more_info"
  // Membership & Billing
  | "membership_upgraded"
  | "membership_cancelled"
  | "membership_expired"
  | "payment_received"
  | "qr_payment_verified"
  // Security
  | "password_changed"
  | "login_new_device"
  | "security_alert";

export function categoryForType(type: string): NotificationCategory {
  switch (type) {
    case "friend_request":
    case "friend_accepted":
    case "friend_removed":
      return "friends";
    case "message":
      return "chat";
    case "file_shared":
    case "share_revoked":
    case "share_downloaded":
      return "sharing";
    case "membership_upgraded":
    case "membership_cancelled":
    case "membership_expired":
    case "payment_received":
    case "qr_payment_verified":
      return "membership";
    case "referral_completed":
    case "profile_updated":
    case "avatar_updated":
      return "account";
    case "password_changed":
    case "login_new_device":
    case "security_alert":
      return "security";
    default:
      return "community";
  }
}

export interface NotificationPreferences {
  community: boolean;
  friends: boolean;
  chat: boolean;
  sharing: boolean;
  membership: boolean;
  account: boolean;
  security: true; // Essential security notifications cannot be disabled
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  community: true,
  friends: true,
  chat: true,
  sharing: true,
  membership: true,
  account: true,
  security: true,
};

export async function notifyUser(
  admin: SupabaseClient,
  input: {
    userId: string;
    type: NotificationType;
    title: string;
    body?: string | null;
    link?: string | null;
    actorId?: string | null;
    entityId?: string | null;
    category?: NotificationCategory;
  }
): Promise<void> {
  try {
    const category = input.category ?? categoryForType(input.type);

    // Check notification preferences unless it is an essential security notification
    if (category !== "security") {
      const { data: prefs } = await admin
        .from("notification_preferences")
        .select("*")
        .eq("user_id", input.userId)
        .maybeSingle();

      if (prefs && prefs[category] === false) {
        // User opted out of this non-essential notification category
        return;
      }
    }

    await admin.from("notifications").insert({
      user_id: input.userId,
      type: input.type,
      category,
      title: input.title.slice(0, 200),
      body: input.body ? input.body.slice(0, 500) : null,
      link: input.link ? input.link.slice(0, 500) : null,
      actor_id: input.actorId ?? null,
      entity_id: input.entityId ?? null,
      is_read: false,
      is_dismissed: false,
    });
  } catch {
    /* notifications are best-effort mirrors of real events */
  }
}
