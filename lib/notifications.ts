/**
 * Server-only notification writer. Notifications are created only from
 * real, server-verified events (friend requests, messages, shares,
 * referral rewards). Fire-and-forget by design: a failed notification
 * insert must never break the underlying action — callers await but
 * ignore failures (all errors are swallowed here).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "message"
  | "file_shared"
  | "referral_completed"
  | "share_revoked"
  // Community (Phase C) — created only from real, server-verified events.
  | "follower_new"
  | "follow_request"
  | "follow_request_accepted"
  | "post_liked"
  | "verification_received"
  | "verification_approved"
  | "verification_rejected"
  | "verification_revoked"
  | "verification_more_info";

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
  }
): Promise<void> {
  try {
    await admin.from("notifications").insert({
      user_id: input.userId,
      type: input.type,
      title: input.title.slice(0, 200),
      body: input.body ? input.body.slice(0, 500) : null,
      link: input.link ? input.link.slice(0, 500) : null,
      actor_id: input.actorId ?? null,
      entity_id: input.entityId ?? null,
    });
  } catch {
    /* notifications are best-effort mirrors of real events */
  }
}
