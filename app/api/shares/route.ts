import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicProfiles } from "@/lib/social/friends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function shape(row: Record<string, unknown>, other: unknown) {
  return {
    id: row.id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes ?? 0),
    status: row.status,
    createdAt: row.created_at,
    other,
  };
}

/** GET /api/shares — my sent and received share history (metadata only). */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });

  const [{ data: sent }, { data: received }] = await Promise.all([
    admin.from("file_shares").select("*").eq("sender_id", user.id).order("created_at", { ascending: false }).limit(100),
    admin.from("file_shares").select("*").eq("recipient_id", user.id).order("created_at", { ascending: false }).limit(100),
  ]);
  type Row = Record<string, unknown> & { sender_id: string; recipient_id: string };
  const sentRows = (sent ?? []) as Row[];
  const recvRows = (received ?? []) as Row[];
  const others = [...new Set([...sentRows.map((r) => r.recipient_id), ...recvRows.map((r) => r.sender_id)])];
  const profiles = await publicProfiles(admin, others);
  return NextResponse.json({
    sent: sentRows.map((r) => shape(r, profiles.get(r.recipient_id) ?? null)),
    received: recvRows.map((r) => shape(r, profiles.get(r.sender_id) ?? null)),
  });
}
