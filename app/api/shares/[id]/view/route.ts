import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/shares/:id/view — record a genuine visitor view of a share.
 *  Guards:
 *  - Senders previewing their own share are NEVER counted.
 *  - 60-second debounce per actor prevents refresh inflation.
 *  - Only authenticated participants may log views.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });

  const { data: share } = await admin
    .from("file_shares")
    .select("sender_id, recipient_id")
    .eq("id", id)
    .maybeSingle();

  if (!share || (share.sender_id !== user.id && share.recipient_id !== user.id)) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }

  // Strictly ignore views from the owner / sender
  if (share.sender_id === user.id) {
    return NextResponse.json({ ok: true, ignored: "owner_preview" });
  }

  // Prevent refresh inflation: check if a view was recorded in the last 60 seconds
  const oneMinuteAgo = new Date(Date.now() - 60 * 1000).toISOString();
  const { data: recentView } = await admin
    .from("share_analytics_events")
    .select("id")
    .eq("share_id", id)
    .eq("event_type", "view")
    .eq("actor_id", user.id)
    .gte("created_at", oneMinuteAgo)
    .limit(1)
    .maybeSingle();

  if (recentView) {
    return NextResponse.json({ ok: true, ignored: "cooldown_active" });
  }

  // Record genuine view event
  await admin.from("share_analytics_events").insert({
    share_id: id,
    event_type: "view",
    actor_id: user.id,
  });

  return NextResponse.json({ ok: true });
}
