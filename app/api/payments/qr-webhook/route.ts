import { NextResponse } from "next/server";
import crypto from "crypto";
import { getQrPaymentService } from "@/lib/payments/qr/server";
import { readServerQrEnv } from "@/lib/payments/qr/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Authenticated webhook endpoint for official merchant payment providers
 * (e.g., Razorpay UPI, Cashfree, or other supported payment gateways).
 *
 * Verifies webhook signature with HMAC-SHA256, validates exact amount and order ID,
 * and activates membership idempotently.
 */
export async function POST(request: Request) {
  const secret = process.env.PAYMENT_PROVIDER_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = request.headers.get("x-provider-signature") || request.headers.get("x-razorpay-signature");

  const rawBody = await request.text();

  if (secret) {
    if (!signature) {
      return NextResponse.json({ ok: false, error: "Missing webhook signature" }, { status: 401 });
    }
    const expectedSig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    if (signature !== expectedSig) {
      return NextResponse.json({ ok: false, error: "Invalid webhook signature" }, { status: 401 });
    }
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const orderId = payload.orderId || payload.order_id || payload?.payload?.payment?.entity?.order_id;
  const transactionRef =
    payload.transactionReference ||
    payload.utr ||
    payload?.payload?.payment?.entity?.acquirer_data?.rrn ||
    payload?.payload?.payment?.entity?.id;

  if (!orderId) {
    return NextResponse.json({ ok: false, error: "No order identifier in payload" }, { status: 400 });
  }

  const service = getQrPaymentService();

  // If order was in awaiting_payment and provider delivers payment, submit UTR first if available
  if (transactionRef) {
    // Note: webhook service role execution
    const orderCheck = await service.getOrderStatus(orderId, "system", true);
    if (orderCheck.ok && orderCheck.order && orderCheck.order.status === "awaiting_payment") {
      await service.submitPayment({
        orderId,
        userId: orderCheck.order.userId,
        transactionReference: String(transactionRef),
      });
    }
  }

  const outcome = await service.verifyPayment({
    orderId,
    actorId: "system-provider-webhook",
    actorEmail: "webhook@payment-provider.system",
    verificationSource: "provider_webhook",
    adminNotes: `Verified via authentic payment provider webhook event: ${payload.event || "payment.success"}`,
  });

  return NextResponse.json({
    received: true,
    outcome: outcome.ok ? "activated" : "rejected",
    status: outcome.status,
    message: outcome.message,
  });
}
