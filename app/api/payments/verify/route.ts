import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentConfig, readPaymentEnv } from "@/lib/payments/config";
import { fetchRazorpayPayment, verifyCheckoutSignature } from "@/lib/payments/razorpay";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { processCapturedPayment } from "@/lib/payments/processor";
import type { PaymentMode } from "@/lib/payments/plans";

/**
 * Post-checkout verification. Entitlement activation happens ONLY here
 * (server-side, after HMAC verification + fetching the payment from
 * Razorpay) or in the signature-verified webhook — never from client
 * claims. Both paths funnel into the idempotent processor, so a webhook
 * racing this call cannot double-extend a subscription.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ code: "payments_not_configured", message: "Payments are not configured on this deployment yet." }, { status: 503 });
  }
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return NextResponse.json({ code: "unauthorized", message: "Please sign in to continue." }, { status: 401 });
  }

  const cfg = getPaymentConfig();
  if (cfg.mode === "disabled") {
    return NextResponse.json({ code: "payments_not_configured", message: "Payments aren’t open yet.", mode: "disabled" }, { status: 503 });
  }
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ code: "payments_not_configured", message: "Payments are not configured on the server yet." }, { status: 503 });
  }

  const body = (await request.json().catch(() => null)) as {
    razorpay_order_id?: unknown;
    razorpay_payment_id?: unknown;
    razorpay_signature?: unknown;
  } | null;
  const orderId = typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id : "";
  const paymentId = typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id : "";
  const signature = typeof body?.razorpay_signature === "string" ? body.razorpay_signature : "";
  if (!orderId || !paymentId || !signature) {
    return NextResponse.json({ code: "invalid_request", message: "Missing payment details." }, { status: 400 });
  }

  if (!verifyCheckoutSignature({ orderId, paymentId, signature, keySecret: cfg.keySecret })) {
    return NextResponse.json({ code: "invalid_signature", message: "We couldn’t verify that payment. If money left your account, contact support — do not retry payment." }, { status: 400 });
  }

  const store = createSupabasePaymentStore(admin);
  const row = await store.findPaymentByOrderId(orderId).catch(() => null);
  if (!row) {
    return NextResponse.json({ code: "order_not_found", message: "We couldn’t find that checkout. Please contact support." }, { status: 404 });
  }
  if (row.user_id !== user.id) {
    return NextResponse.json({ code: "forbidden", message: "That checkout belongs to a different account." }, { status: 403 });
  }

  let payment;
  try {
    payment = await fetchRazorpayPayment(cfg, paymentId);
  } catch (err) {
    console.error("[payments/verify] Razorpay payment fetch failed:", err);
    return NextResponse.json({ code: "provider_error", message: "We couldn’t confirm the payment with the provider yet. The webhook will reconcile it shortly." }, { status: 502 });
  }

  if (payment.status !== "captured") {
    return NextResponse.json(
      { code: "payment_pending", status: payment.status ?? "unknown", message: "Payment received — confirmation is still settling. Your plan updates automatically once the provider confirms." },
      { status: 202 }
    );
  }

  const outcome = await processCapturedPayment(
    store,
    {
      userId: user.id,
      plan: row.plan,
      orderId,
      payment,
      mode: cfg.mode as PaymentMode,
      expectedAmountCents: row.amount_cents,
      expectedCurrency: row.currency,
    },
    readPaymentEnv().planOverrides
  );

  if (outcome.outcome === "activated") {
    return NextResponse.json({ status: "activated", plan: outcome.plan, periodEnd: outcome.periodEnd, mode: outcome.mode });
  }
  if (outcome.outcome === "duplicate") {
    return NextResponse.json({ status: "activated", plan: outcome.plan, duplicate: true, mode: cfg.mode });
  }
  return NextResponse.json({ code: "verification_failed", message: "We couldn’t verify that payment.", reason: outcome.outcome === "ignored" ? outcome.reason : undefined }, { status: 400 });
}
