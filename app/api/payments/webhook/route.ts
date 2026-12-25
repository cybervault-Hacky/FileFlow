import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentConfig, readPaymentEnv } from "@/lib/payments/config";
import { verifyWebhookSignature } from "@/lib/payments/razorpay";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { processWebhookEvent } from "@/lib/payments/processor";
import type { PaymentMode } from "@/lib/payments/plans";
import type { RazorpayWebhookEvent } from "@/lib/payments/types";

/**
 * Razorpay webhook receiver.
 * Security contract:
 *  - The EXACT raw body is HMAC-verified against RAZORPAY_WEBHOOK_SECRET
 *    before any parsing/use. Bad signatures → 400, nothing recorded.
 *  - The processing mode ("test"|"live") comes from server env config,
 *    never the payload — test events can never activate live entitlements
 *    and vice versa.
 *  - Processing is idempotent: redeliveries return 200 {duplicate}
 *    without extending subscriptions twice.
 *  - Transient store failures return 500 so Razorpay retries.
 * Configure this URL in Razorpay Dashboard → Settings → Webhooks:
 *   https://YOUR_DOMAIN/api/payments/webhook
 * Events: payment.captured, payment.failed, order.paid,
 *         refund.created, refund.processed (+ subscription.* if adopted).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const cfg = getPaymentConfig();
  if (!cfg.webhookSecret) {
    return NextResponse.json({ code: "payments_not_configured", message: "Webhook secret is not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");
  if (!verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
    return NextResponse.json({ code: "invalid_signature" }, { status: 400 });
  }

  if (cfg.mode === "disabled") {
    // Credentials incomplete: ask Razorpay to retry later rather than
    // silently dropping paid events.
    return NextResponse.json({ code: "payments_not_configured" }, { status: 503 });
  }
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ code: "payments_not_configured" }, { status: 503 });
  }

  let event: RazorpayWebhookEvent;
  try {
    event = JSON.parse(rawBody) as RazorpayWebhookEvent;
  } catch {
    return NextResponse.json({ code: "invalid_payload" }, { status: 400 });
  }
  if (!event?.event) {
    return NextResponse.json({ code: "invalid_payload" }, { status: 400 });
  }

  try {
    const store = createSupabasePaymentStore(admin);
    const outcome = await processWebhookEvent(store, event, cfg.mode as PaymentMode, {
      webhookEventId: request.headers.get("x-razorpay-event-id"),
      planOverrides: readPaymentEnv().planOverrides,
    });
    return NextResponse.json({ received: true, outcome: outcome.outcome });
  } catch (err) {
    console.error("[payments/webhook] processing failed (Razorpay should retry):", err);
    return NextResponse.json({ code: "processing_failed" }, { status: 500 });
  }
}
