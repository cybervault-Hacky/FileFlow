import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/notifications/read {id?, category?} — mark one, a category, or all when omitted as read. */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const body = (await request.json().catch(() => null)) as { id?: unknown; category?: unknown } | null;

  let query = admin
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  if (typeof body?.id === "string" && body.id) {
    query = query.eq("id", body.id);
  } else if (typeof body?.category === "string" && body.category && body.category !== "all") {
    query = query.eq("category", body.category);
  }

  const { error } = await query;
  if (error) return NextResponse.json({ code: "mark_read_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
