/**
 * Payment event processing — the ONLY path allowed to activate, extend,
 * or revoke paid entitlements. Callers must present server-verified data:
 * either a signature-verified Razorpay webhook payload, or a payment
 * fetched server-to-server from Razorpay after checkout-signature
 * verification. Frontend responses never reach this module directly.
 *
 * Idempotency: Razorpay may deliver the same webhook (and the checkout
 * verify call may race it). Uniqueness is enforced in the store by
 * razorpay_payment_id / razorpay_order_id / webhook_event_id; a unique
 * violation or an existing captured payment short-circuits to
 * { outcome: "duplicate" } without extending the period twice.
 */
import {
  effectivePlan,
  isPaidPlan,
  nextPeriod,
  resolvePlans,
  type PaidPlanId,
  type PaymentMode,
  type PlanOverrides,
} from "./plans";
import type {
  PaymentRow,
  PaymentStore,
  RazorpayPaymentEntity,
  RazorpaySubscriptionEntity,
  RazorpayWebhookEvent,
  SubscriptionRow,
} from "./types";

export type ProcessOutcome =
  | { outcome: "activated"; userId: string; plan: PaidPlanId; periodEnd: string; mode: PaymentMode }
  | { outcome: "duplicate"; userId: string; plan: PaidPlanId }
  | { outcome: "recorded"; status: string }
  | { outcome: "ignored"; reason: string };

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return code === "23505" || code === "23505" /* pg unique_violation */ || String((err as { message?: unknown }).message ?? "").includes("duplicate key");
}

function noteString(notes: Record<string, unknown> | null | undefined, key: string): string | null {
  const v = notes?.[key];
  return typeof v === "string" && v ? v : null;
}

export interface CapturedPaymentInput {
  userId: string;
  plan: PaidPlanId;
  orderId: string;
  payment: RazorpayPaymentEntity;
  mode: PaymentMode;
  webhookEventId?: string | null;
  /** Expected amount/currency from our DB order row; when set, a mismatch aborts activation. */
  expectedAmountCents?: number;
  expectedCurrency?: string;
}

/**
 * Activate (or renew) Pro from a verified captured payment.
 * Returns "duplicate" when this payment was already processed.
 */
export async function processCapturedPayment(
  store: PaymentStore,
  input: CapturedPaymentInput,
  overrides: PlanOverrides = {},
  now: Date = new Date()
): Promise<ProcessOutcome> {
  const plans = resolvePlans(overrides);
  const planDef = plans[input.plan];
  const p = input.payment;

  if (!p.id || p.status !== "captured") {
    return { outcome: "ignored", reason: `payment not captured (status=${p.status ?? "unknown"})` };
  }
  if (p.order_id && p.order_id !== input.orderId) {
    return { outcome: "ignored", reason: "order_id mismatch" };
  }
  const amount = typeof p.amount === "number" ? p.amount : undefined;
  if (input.expectedAmountCents !== undefined && amount !== input.expectedAmountCents) {
    return { outcome: "ignored", reason: "amount mismatch — refusing activation" };
  }
  if (amount !== undefined && amount !== planDef.amountCents) {
    return { outcome: "ignored", reason: "amount does not match plan price — refusing activation" };
  }
  if (p.currency && p.currency.toUpperCase() !== planDef.currency.toUpperCase()) {
    return { outcome: "ignored", reason: "currency mismatch — refusing activation" };
  }

  // The order row created at checkout (status "created", no payment id
  // yet) is LINKED to this payment and updated in place — inserting a
  // second row would collide on the unique razorpay_order_id.
  let existing = await store.findPaymentByRazorpayId(p.id);
  if (!existing) {
    const byOrder = await store.findPaymentByOrderId(input.orderId);
    if (byOrder && byOrder.status !== "captured") existing = byOrder;
    else if (byOrder && byOrder.status === "captured") {
      return { outcome: "duplicate", userId: input.userId, plan: input.plan };
    }
  }
  if (existing && existing.status === "captured") {
    return { outcome: "duplicate", userId: input.userId, plan: input.plan };
  }

  let paymentRow: PaymentRow;
  try {
    if (existing) {
      await store.updatePayment(existing.id, {
        razorpay_payment_id: p.id,
        status: "captured",
        method: p.method ?? existing.method,
        failure_reason: null,
        webhook_event_id: input.webhookEventId ?? existing.webhook_event_id,
      });
      paymentRow = { ...existing, razorpay_payment_id: p.id, status: "captured" };
    } else {
      paymentRow = await store.insertPayment({
        user_id: input.userId,
        razorpay_payment_id: p.id,
        razorpay_order_id: input.orderId,
        razorpay_subscription_id: p.subscription_id ?? null,
        plan: input.plan,
        amount_cents: amount ?? planDef.amountCents,
        currency: (p.currency || planDef.currency).toUpperCase(),
        status: "captured",
        mode: input.mode,
        method: p.method ?? null,
        failure_reason: null,
        webhook_event_id: input.webhookEventId ?? null,
      });
    }
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { outcome: "duplicate", userId: input.userId, plan: input.plan };
    }
    throw err;
  }

  const entitlement = await store.getEntitlement(input.userId);
  const period = nextPeriod(input.plan, entitlement, now);

  await store.upsertSubscription({
    user_id: input.userId,
    razorpay_subscription_id: p.subscription_id ?? null,
    plan: input.plan,
    status: "active",
    mode: input.mode,
    current_period_start: period.start.toISOString(),
    current_period_end: period.end.toISOString(),
    cancel_at_period_end: false,
  });
  await store.upsertEntitlement({
    user_id: input.userId,
    plan: input.plan,
    status: "active",
    mode: input.mode,
    current_period_start: period.start.toISOString(),
    current_period_end: period.end.toISOString(),
    source_payment_id: paymentRow.id,
    updated_at: now.toISOString(),
  });

  return {
    outcome: "activated",
    userId: input.userId,
    plan: input.plan,
    periodEnd: period.end.toISOString(),
    mode: input.mode,
  };
}

/** Record a failed payment. Never touches entitlements. */
export async function processFailedPayment(
  store: PaymentStore,
  input: {
    orderId: string;
    payment: RazorpayPaymentEntity;
    mode: PaymentMode;
    webhookEventId?: string | null;
  },
  overrides: PlanOverrides = {}
): Promise<ProcessOutcome> {
  const p = input.payment;
  const byOrder = await store.findPaymentByOrderId(input.orderId);
  const reason = p.error_description || "payment failed";

  if (byOrder) {
    if (byOrder.status === "captured") return { outcome: "duplicate", userId: byOrder.user_id, plan: byOrder.plan };
    await store.updatePayment(byOrder.id, {
      razorpay_payment_id: p.id ?? byOrder.razorpay_payment_id,
      status: "failed",
      method: p.method ?? byOrder.method,
      failure_reason: reason,
      webhook_event_id: input.webhookEventId ?? byOrder.webhook_event_id,
    });
    return { outcome: "recorded", status: "failed" };
  }

  const userId = noteString(p.notes, "user_id");
  const planRaw = noteString(p.notes, "plan");
  if (!userId || !isPaidPlan(planRaw)) {
    return { outcome: "ignored", reason: "failed payment has no matching order or user/plan notes" };
  }
  const plans = resolvePlans(overrides);
  await store.insertPayment({
    user_id: userId,
    razorpay_payment_id: p.id ?? null,
    razorpay_order_id: input.orderId,
    razorpay_subscription_id: p.subscription_id ?? null,
    plan: planRaw,
    amount_cents: typeof p.amount === "number" ? p.amount : plans[planRaw].amountCents,
    currency: (p.currency || plans[planRaw].currency).toUpperCase(),
    status: "failed",
    mode: input.mode,
    method: p.method ?? null,
    failure_reason: reason,
    webhook_event_id: input.webhookEventId ?? null,
  });
  return { outcome: "recorded", status: "failed" };
}

/** Refund: mark the payment refunded and revoke its entitlement if it is the source. */
export async function processRefund(
  store: PaymentStore,
  input: { razorpayPaymentId: string; mode: PaymentMode; webhookEventId?: string | null },
  now: Date = new Date()
): Promise<ProcessOutcome> {
  const payment = await store.findPaymentByRazorpayId(input.razorpayPaymentId);
  if (!payment) return { outcome: "ignored", reason: "refund for unknown payment" };
  await store.updatePayment(payment.id, {
    status: "refunded",
    webhook_event_id: input.webhookEventId ?? payment.webhook_event_id,
  });
  const entitlement = await store.getEntitlement(payment.user_id);
  if (entitlement && entitlement.source_payment_id === payment.id) {
    await store.upsertEntitlement({
      ...entitlement,
      status: "refunded",
      updated_at: now.toISOString(),
    });
  }
  return { outcome: "recorded", status: "refunded" };
}

/**
 * Razorpay Subscriptions-API events (used only if/when auto-renewing
 * subscriptions are adopted; harmless to support now). The user/plan are
 * taken from signed order notes written server-side at creation time.
 */
export async function processSubscriptionEvent(
  store: PaymentStore,
  sub: { entity?: RazorpaySubscriptionEntity } | undefined,
  mode: PaymentMode,
  now: Date = new Date()
): Promise<ProcessOutcome> {
  const entity = sub?.entity;
  if (!entity?.id) return { outcome: "ignored", reason: "subscription event without id" };
  const userId = noteString(entity.notes, "user_id");
  const planRaw = noteString(entity.notes, "plan");
  const status = String(entity.status ?? "").toLowerCase();

  if ((status === "cancelled" || status === "completed" || status === "expired") && userId) {
    const entitlement = await store.getEntitlement(userId);
    if (entitlement) {
      await store.upsertEntitlement({
        ...entitlement,
        status: status === "cancelled" ? "cancelled" : "expired",
        updated_at: now.toISOString(),
      });
    }
    return { outcome: "recorded", status };
  }

  if (status === "active" && userId && isPaidPlan(planRaw)) {
    const start = entity.current_start ? new Date(entity.current_start * 1000) : now;
    const end = entity.current_end ? new Date(entity.current_end * 1000) : nextPeriod(planRaw, null, now).end;
    const row: Omit<SubscriptionRow, "id" | "created_at" | "updated_at"> = {
      user_id: userId,
      razorpay_subscription_id: entity.id,
      plan: planRaw,
      status: "active",
      mode,
      current_period_start: start.toISOString(),
      current_period_end: end.toISOString(),
      cancel_at_period_end: false,
    };
    await store.upsertSubscription(row);
    await store.upsertEntitlement({
      user_id: userId,
      plan: planRaw,
      status: "active",
      mode,
      current_period_start: start.toISOString(),
      current_period_end: end.toISOString(),
      source_payment_id: null,
      updated_at: now.toISOString(),
    });
    return { outcome: "activated", userId, plan: planRaw, periodEnd: end.toISOString(), mode };
  }

  return { outcome: "ignored", reason: `subscription status "${status}" not actionable` };
}

/**
 * Dispatch a signature-verified webhook event. `mode` comes from server
 * configuration (test keys → "test"), never from the payload, so test
 * events can never masquerade as live revenue.
 */
export async function processWebhookEvent(
  store: PaymentStore,
  event: RazorpayWebhookEvent,
  mode: PaymentMode,
  opts: { webhookEventId?: string | null; planOverrides?: PlanOverrides; now?: Date } = {}
): Promise<ProcessOutcome> {
  const now = opts.now ?? new Date();
  const payment: RazorpayPaymentEntity | undefined = event.payload?.payment?.entity;
  const orderEntity = event.payload?.order?.entity;

  switch (event.event) {
    case "payment.captured":
    case "order.paid": {
      if (!payment?.id) return { outcome: "ignored", reason: "captured event without payment entity" };
      const orderId = payment.order_id || orderEntity?.id || "";
      if (!orderId) return { outcome: "ignored", reason: "captured event without order id" };
      const byOrder = await store.findPaymentByOrderId(orderId);
      const userId = byOrder?.user_id || noteString(payment.notes, "user_id") || noteString(orderEntity?.notes, "user_id");
      const planRaw = byOrder?.plan || noteString(payment.notes, "plan") || noteString(orderEntity?.notes, "plan");
      if (!userId || !isPaidPlan(planRaw)) {
        return { outcome: "ignored", reason: "captured payment has no known user/plan" };
      }
      return processCapturedPayment(
        store,
        {
          userId,
          plan: planRaw,
          orderId,
          payment,
          mode,
          webhookEventId: opts.webhookEventId ?? null,
          expectedAmountCents: byOrder?.amount_cents,
          expectedCurrency: byOrder?.currency,
        },
        opts.planOverrides,
        now
      );
    }
    case "payment.failed": {
      if (!payment) return { outcome: "ignored", reason: "failed event without payment entity" };
      return processFailedPayment(
        store,
        { orderId: payment.order_id || "", payment, mode, webhookEventId: opts.webhookEventId ?? null },
        opts.planOverrides
      );
    }
    case "refund.created":
    case "refund.processed": {
      const refund = event.payload?.refund?.entity;
      const paymentId = refund?.payment_id || payment?.id || "";
      if (!paymentId) return { outcome: "ignored", reason: "refund event without payment id" };
      return processRefund(store, { razorpayPaymentId: paymentId, mode, webhookEventId: opts.webhookEventId ?? null }, now);
    }
    case "subscription.activated":
    case "subscription.charged":
    case "subscription.cancelled":
    case "subscription.completed":
    case "subscription.expired": {
      const handled = await processSubscriptionEvent(store, event.payload?.subscription, mode, now);
      return handled;
    }
    default:
      return { outcome: "ignored", reason: `unhandled event ${event.event}` };
  }
}

/** Convenience for status endpoints/tests. */
export function describeEntitlement(
  entitlement: Parameters<typeof effectivePlan>[0],
  now: Date = new Date()
): { plan: string; active: boolean } {
  return { plan: effectivePlan(entitlement, now), active: effectivePlan(entitlement, now) !== "free" };
}
