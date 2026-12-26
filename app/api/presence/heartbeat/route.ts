import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_PRESENCE_STATUSES = ["online", "away", "busy", "dnd", "invisible"] as const;
export type PresenceStatus = (typeof VALID_PRESENCE_STATUSES)[number];

/**
 * POST /api/presence/heartbeat
 * Updates presence heartbeat, active status, and optional custom status message.
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "social_not_configured" }, { status: 503 });

  let status: PresenceStatus = "online";
  let customStatus: string | null = null;

  try {
    const body = (await request.json().catch(() => null)) as {
      status?: unknown;
      customStatus?: unknown;
    } | null;

    if (typeof body?.status === "string" && (VALID_PRESENCE_STATUSES as readonly string[]).includes(body.status)) {
      status = body.status as PresenceStatus;
    }
    if (typeof body?.customStatus === "string") {
      customStatus = body.customStatus.trim().slice(0, 80) || null;
    }
  } catch {
    /* default online with no custom status */
  }

  const patch: Record<string, unknown> = {
    user_id: user.id,
    last_seen_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (status) patch.status = status;
  if (customStatus !== undefined) patch.custom_status = customStatus;

  await admin.from("user_presence").upsert(patch, { onConflict: "user_id" });

  return NextResponse.json({ ok: true, status, customStatus });
}
