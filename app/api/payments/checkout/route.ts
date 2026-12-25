import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPaymentConfig, getPlans } from "@/lib/payments/config";
import { createRazorpayOrder } from "@/lib/payments/razorpay";
import { createSupabasePaymentStore } from "@/lib/payments/store";
import { isPaidPlan, type PaymentMode } from "@/lib/payments/plans";

/**
 * Create a Razorpay order server-side for a signed-in user.
 * Amounts always come from the server plan catalogue — never the client.
 * When payments are disabled this returns a clear 503 state (no fake
 * order, no production error page).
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

  const body = (await request.json().catch(() => null)) as { plan?: unknown } | null;
  const planId = typeof body?.plan === "string" ? body.plan : "";
  if (!isPaidPlan(planId)) {
    return NextResponse.json({ code: "invalid_plan", message: "Please choose Pro Monthly or Pro Yearly." }, { status: 400 });
  }

  const cfg = getPaymentConfig();
  if (cfg.mode === "disabled") {
    return NextResponse.json(
      { code: "payments_not_configured", message: "Payments aren’t open yet — Pro billing launches soon. Nothing is charged today.", mode: "disabled" },
      { status: 503 }
    );
  }
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json({ code: "payments_not_configured", message: "Payments are not configured on the server yet." }, { status: 503 });
  }

  const plans = getPlans();
  const def = plans[planId];
  const store = createSupabasePaymentStore(admin);

  let order;
  try {
    order = await createRazorpayOrder(cfg, {
      amountCents: def.amountCents,
      currency: def.currency,
      receipt: `ff_${user.id.slice(0, 8)}_${Date.now()}`.slice(0, 40),
      notes: { user_id: user.id, plan: planId },
    });
  } catch (err) {
    console.error("[payments/checkout] Razorpay order creation failed:", err);
    return NextResponse.json({ code: "provider_error", message: "We couldn’t reach the payment provider. Please try again." }, { status: 502 });
  }

  try {
    await store.insertPayment({
      user_id: user.id,
      razorpay_payment_id: null,
      razorpay_order_id: order.id,
      razorpay_subscription_id: null,
      plan: planId,
      amount_cents: order.amount,
      currency: order.currency.toUpperCase(),
      status: "created",
      mode: cfg.mode as PaymentMode,
      method: null,
      failure_reason: null,
      webhook_event_id: null,
    });
  } catch (err) {
    console.error("[payments/checkout] recording order failed:", err);
    return NextResponse.json({ code: "provider_error", message: "We couldn’t start checkout. Please try again." }, { status: 502 });
  }

  return NextResponse.json({
    orderId: order.id,
    amountCents: order.amount,
    currency: order.currency.toUpperCase(),
    keyId: cfg.keyId,
    mode: cfg.mode,
    plan: planId,
    prefill: {
      name: typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name : "",
      email: user.email ?? "",
    },
  });
}
