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
    adminNotes?: unknown;
  } | null;

  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  const adminNotes = typeof body?.adminNotes === "string" ? body.adminNotes.trim() : undefined;

  if (!orderId) {
    return NextResponse.json({ ok: false, error: "Order ID is required." }, { status: 400 });
  }

  const service = getQrPaymentService();
  const outcome = await service.verifyPayment({
    orderId,
    actorId: ctx.userId,
    actorEmail: ctx.email,
    verificationSource: "developer_manual_review",
    adminNotes,
  });

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, error: outcome.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    status: outcome.status,
    periodEnd: outcome.periodEnd,
    message: outcome.message,
    order: outcome.order,
  });
}
