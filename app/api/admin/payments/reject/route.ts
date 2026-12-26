import { NextResponse } from "next/server";
import { requireControlCenterDeveloper } from "@/lib/admin/server";
import { getQrPaymentService } from "@/lib/payments/qr/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as {
    orderId?: unknown;
    reason?: unknown;
  } | null;

  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";

  if (!orderId) {
    return NextResponse.json({ ok: false, error: "Order ID is required." }, { status: 400 });
  }

  if (!reason) {
    return NextResponse.json({ ok: false, error: "A rejection reason is required." }, { status: 400 });
  }

  const service = getQrPaymentService();
  const outcome = await service.rejectPayment({
    orderId,
    actorId: ctx.userId,
    actorEmail: ctx.email,
    reason,
  });

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, error: outcome.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    status: outcome.status,
    message: outcome.message,
    order: outcome.order,
  });
}
