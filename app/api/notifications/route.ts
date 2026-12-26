import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicProfiles } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/notifications — my real notifications (newest first). */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data } = await admin
    .from("notifications")
    .select("id, type, title, body, link, is_read, created_at, actor_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  type Row = {
    id: string;
    type: string;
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
    return {
      id: r.id,
      type: r.type,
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

  return NextResponse.json({ notifications });
}
