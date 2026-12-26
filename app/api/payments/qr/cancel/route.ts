import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getQrPaymentService } from "@/lib/payments/qr/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Unavailable" }, { status: 503 });
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { orderId?: unknown } | null;
  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";

  if (!orderId) {
    return NextResponse.json({ ok: false, error: "Order ID is required." }, { status: 400 });
  }

  const service = getQrPaymentService();
  const outcome = await service.cancelPayment(orderId, user.id);

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, error: outcome.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, status: outcome.status, order: outcome.order });
}
