import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/notifications/preferences — get my notification preferences */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });

  const { data } = await admin
    .from("notification_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  const preferences: NotificationPreferences = data
    ? {
        community: data.community ?? true,
        friends: data.friends ?? true,
        chat: data.chat ?? true,
        sharing: data.sharing ?? true,
        membership: data.membership ?? true,
        account: data.account ?? true,
        security: true, // Always true
      }
    : DEFAULT_NOTIFICATION_PREFERENCES;

  return NextResponse.json({ preferences });
}

/** PUT /api/notifications/preferences — update notification preferences */
export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "notifications_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as Partial<NotificationPreferences> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ code: "invalid_body" }, { status: 400 });
  }

  const payload = {
    user_id: user.id,
    community: typeof body.community === "boolean" ? body.community : true,
    friends: typeof body.friends === "boolean" ? body.friends : true,
    chat: typeof body.chat === "boolean" ? body.chat : true,
    sharing: typeof body.sharing === "boolean" ? body.sharing : true,
    membership: typeof body.membership === "boolean" ? body.membership : true,
    account: typeof body.account === "boolean" ? body.account : true,
    security: true, // Essential security notifications cannot be disabled
    updated_at: new Date().toISOString(),
  };

  const { error } = await admin.from("notification_preferences").upsert(payload);
  if (error) {
    return NextResponse.json({ code: "update_preferences_failed" }, { status: 500 });
  }

  return NextResponse.json({
    preferences: {
      community: payload.community,
      friends: payload.friends,
      chat: payload.chat,
      sharing: payload.sharing,
      membership: payload.membership,
      account: payload.account,
      security: true as const,
    },
  });
}
