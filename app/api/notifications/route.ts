import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicProfiles } from "@/lib/social/friends";
import { categoryForType, type NotificationCategory } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/notifications — my real notifications (newest first).
 *  Supports ?category=...&unreadOnly=true&limit=...&offset=... */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const categoryParam = (url.searchParams.get("category") ?? "").toLowerCase().trim();
  const unreadOnly = url.searchParams.get("unreadOnly") === "true";
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
  const offset = Math.min(1000, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));

  // Query unread rows for accurate unread counts and category counts
  const { data: allUnreadData } = await admin
    .from("notifications")
    .select("id, type, category")
    .eq("user_id", user.id)
    .eq("is_read", false)
    .eq("is_dismissed", false);

  const categoryCounts: Record<NotificationCategory, number> = {
    community: 0,
    friends: 0,
    chat: 0,
    sharing: 0,
    membership: 0,
    account: 0,
    security: 0,
  };

  for (const row of (allUnreadData ?? []) as Array<{ id: string; type: string; category?: string | null }>) {
    const cat = (row.category as NotificationCategory) || categoryForType(row.type);
    if (cat in categoryCounts) {
      categoryCounts[cat]++;
    }
  }
  const totalUnreadCount = (allUnreadData ?? []).length;

  // Build notifications query
  let query = admin
    .from("notifications")
    .select("id, type, category, title, body, link, is_read, created_at, actor_id, is_dismissed")
    .eq("user_id", user.id)
    .eq("is_dismissed", false)
    .order("created_at", { ascending: false });

  if (categoryParam && categoryParam !== "all") {
    query = query.eq("category", categoryParam);
  }
  if (unreadOnly) {
    query = query.eq("is_read", false);
  }

  const { data } = await query.range(offset, offset + limit - 1);

  type Row = {
    id: string;
    type: string;
    category?: string | null;
    title: string;
    body: string | null;
    link: string | null;
    is_read: boolean;
    created_at: string;
    actor_id: string | null;
  };
  const rows = (data ?? []) as Row[];
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))] as string[];
  const actors = actorIds.length ? await publicProfiles(admin, actorIds) : new Map();

  const notifications = rows.map((r) => {
    const actor = r.actor_id ? actors.get(r.actor_id) ?? null : null;
    const cat = (r.category as NotificationCategory) || categoryForType(r.type);
    return {
      id: r.id,
      type: r.type,
      category: cat,
      title: r.title,
      body: r.body,
      link: r.link,
      is_read: r.is_read,
      created_at: r.created_at,
      actor: actor
        ? {
            id: actor.id,
            displayName: actor.displayName,
            avatarId: actor.avatarId,
            avatarUrl: actor.avatarUrl,
            frameId: actor.frameId,
            identityTier: actor.identityTier,
          }
        : null,
    };
  });

  return NextResponse.json({
    notifications,
    unreadCount: totalUnreadCount,
    categoryCounts,
  });
}

/** DELETE /api/notifications { id?: string, allDismissed?: boolean }
 *  Dismisses one or all notifications. */
export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { id?: string; allDismissed?: boolean } | null;
  const id = typeof body?.id === "string" ? body.id : null;

  let q = admin.from("notifications").update({ is_dismissed: true }).eq("user_id", user.id);
  if (id) {
    q = q.eq("id", id);
  }
  const { error } = await q;
  if (error) return NextResponse.json({ code: "dismiss_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
