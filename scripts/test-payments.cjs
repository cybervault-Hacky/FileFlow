/* FileFlow payments/subscriptions/usage verification. Run: npm run test:payments
 * Compiles lib/payments (pure parts) to .test-build-payments (CommonJS), then
 * exercises config mode resolution (live-safety), Razorpay signature
 * verification, plan/entitlement rules, and the idempotent payment
 * processor against an in-memory fake store that enforces the same
 * uniqueness rules as the SQL schema. No network, no real credentials,
 * no fake "live" payments — test mode is always labelled test. */
const assert = require("node:assert");
const path = require("node:path");
const build = path.join(__dirname, "..", ".test-build-payments");
const plans = require(path.join(build, "payments/plans.js"));
const config = require(path.join(build, "payments/config.js"));
const razorpay = require(path.join(build, "payments/razorpay.js"));
const processor = require(path.join(build, "payments/processor.js"));

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log("  ok -", name); };

/* ---------- fake store: mirrors SQL unique constraints ---------- */
function fakeStore(seedPayments = []) {
  const payments = new Map(); // id -> row
  const subscriptions = [];
  const entitlements = new Map();
  const usage = [];
  let seq = 0;
  const uniqErr = () => { const e = new Error("duplicate key value violates unique constraint"); e.code = "23505"; return e; };
  const insertPayment = async (row) => {
    for (const p of payments.values()) {
      if (row.razorpay_payment_id && p.razorpay_payment_id === row.razorpay_payment_id) throw uniqErr();
      if (p.razorpay_order_id === row.razorpay_order_id) throw uniqErr();
    }
    const full = { ...row, id: `pay_${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    payments.set(full.id, full);
    return full;
  };
  for (const p of seedPayments) payments.set(p.id, { ...p });
  return {
    payments, subscriptions, entitlements, usage,
    findPaymentByRazorpayId: async (id) => [...payments.values()].find((p) => p.razorpay_payment_id === id) || null,
    findPaymentByOrderId: async (id) => [...payments.values()].find((p) => p.razorpay_order_id === id) || null,
    findPaymentById: async (id) => payments.get(id) || null,
    insertPayment,
    updatePayment: async (id, patch) => { const p = payments.get(id); Object.assign(p, patch); },
    getEntitlement: async (uid) => entitlements.get(uid) || null,
    upsertSubscription: async (row) => {
      const full = { ...row, id: `sub_${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      subscriptions.push(full);
      return full;
    },
    findSubscriptionByRazorpayId: async (id) => subscriptions.find((s) => s.razorpay_subscription_id === id) || null,
    upsertEntitlement: async (row) => { entitlements.set(row.user_id, { ...row }); },
    countUsageSince: async (uid, sinceIso) => usage.filter((u) => u.user_id === uid && u.recorded_at >= sinceIso).length,
    insertUsage: async (uid, tool) => { usage.push({ user_id: uid, tool_type: tool, recorded_at: new Date().toISOString() }); },
  };
}

const FULL_TEST_ENV = {
  razorpayKeyId: "rzp_test_123",
  razorpayKeySecret: "test_secret",
  razorpayWebhookSecret: "test_webhook_secret",
  appUrl: "http://127.0.0.1:3000",
  serviceRoleKey: "service-role-test",
};
const NOW = new Date("2026-12-25T10:00:00.000Z");
const UID = "11111111-1111-4111-8111-111111111111";

(async () => {
  /* ---- config / live safety ---- */
  await t("config: nothing set -> disabled with named reasons, never live", async () => {
    const c = config.resolvePaymentConfig({});
    assert.equal(c.mode, "disabled");
    assert.equal(c.keyId, "");
    assert.ok(c.disabledReasons.some((r) => /RAZORPAY_KEY_ID/.test(r)));
    assert.ok(c.disabledReasons.some((r) => /LIVE_PAYMENT_ENABLED/.test(r)));
  });
  await t("config: test keys + all creds -> test mode even if live flag on", async () => {
    const c = config.resolvePaymentConfig({ ...FULL_TEST_ENV, livePaymentEnabled: "true" });
    assert.equal(c.mode, "test");
  });
  await t("config: live requires flag AND rzp_live_ key AND all creds", async () => {
    const live = { ...FULL_TEST_ENV, razorpayKeyId: "rzp_live_123" };
    assert.equal(config.resolvePaymentConfig({ ...live, livePaymentEnabled: "false" }).mode, "disabled");
    assert.equal(config.resolvePaymentConfig({ ...live, livePaymentEnabled: "true" }).mode, "live");
    const noService = { ...live, livePaymentEnabled: "true", serviceRoleKey: undefined };
    assert.equal(config.resolvePaymentConfig(noService).mode, "disabled");
  });
  await t("config: unknown key prefix -> disabled", async () => {
    const c = config.resolvePaymentConfig({ ...FULL_TEST_ENV, razorpayKeyId: "rzp_zzz_1" });
    assert.equal(c.mode, "disabled");
  });

  /* ---- signatures ---- */
  await t("checkout signature: roundtrip ok, wrong secret / tampering rejected", async () => {
    const secret = "s3cr3t";
    const sig = razorpay.hmacSha256Hex(secret, "order_1|pay_1");
    assert.equal(razorpay.verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature: sig, keySecret: secret }), true);
    assert.equal(razorpay.verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_2", signature: sig, keySecret: secret }), false);
    assert.equal(razorpay.verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature: sig, keySecret: "wrong" }), false);
    assert.equal(razorpay.verifyCheckoutSignature({ orderId: "order_1", paymentId: "pay_1", signature: "short", keySecret: secret }), false);
  });
  await t("webhook signature: exact-body HMAC ok, edited body rejected", async () => {
    const secret = "whsec_test";
    const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_9" } } } });
    const sig = razorpay.hmacSha256Hex(secret, body);
    assert.equal(razorpay.verifyWebhookSignature(body, sig, secret), true);
    assert.equal(razorpay.verifyWebhookSignature(body + " ", sig, secret), false);
    assert.equal(razorpay.verifyWebhookSignature(body, sig, "other"), false);
    assert.equal(razorpay.verifyWebhookSignature(body, null, secret), false);
  });

  /* ---- plans / entitlements ---- */
  await t("catalogue: monthly matches pricing page ($8), yearly $80, free 20/day", async () => {
    assert.equal(plans.PLANS.pro_monthly.amountCents, 800);
    assert.equal(plans.PLANS.pro_yearly.amountCents, 8000);
    assert.equal(plans.PLANS.free.dailyLimit, 20);
    const custom = plans.resolvePlans({ monthlyAmountCents: 999, freeDailyLimit: 5 });
    assert.equal(custom.pro_monthly.amountCents, 999);
    assert.equal(custom.free.dailyLimit, 5);
  });
  await t("effectivePlan: active Pro wins; expired/cancelled/refunded fall back to free", async () => {
    const active = { plan: "pro_monthly", status: "active", current_period_end: "2027-01-01T00:00:00.000Z" };
    assert.equal(plans.effectivePlan(active, NOW), "pro_monthly");
    assert.equal(plans.effectivePlan({ ...active, current_period_end: "2026-01-01T00:00:00.000Z" }, NOW), "free");
    assert.equal(plans.effectivePlan({ ...active, status: "cancelled" }, NOW), "free");
    assert.equal(plans.effectivePlan({ ...active, status: "refunded" }, NOW), "free");
    assert.equal(plans.effectivePlan(null, NOW), "free");
  });
  await t("nextPeriod: renewal extends from current end; expired/switch starts now", async () => {
    const current = { plan: "pro_monthly", status: "active", current_period_end: "2027-01-10T00:00:00.000Z" };
    const renew = plans.nextPeriod("pro_monthly", current, NOW);
    assert.equal(renew.start.toISOString(), "2027-01-10T00:00:00.000Z");
    assert.equal(renew.end.toISOString(), "2027-02-09T00:00:00.000Z");
    const fresh = plans.nextPeriod("pro_yearly", current, NOW);
    assert.equal(fresh.start.toISOString(), NOW.toISOString());
    assert.equal(fresh.end.toISOString(), "2027-12-25T10:00:00.000Z");
  });
  await t("usageStatus: free counts down and exhausts; pro unlimited", async () => {
    assert.deepEqual(plans.usageStatus("free", 18), { plan: "free", dailyLimit: 20, usedToday: 18, remaining: 2, exhausted: false });
    assert.equal(plans.usageStatus("free", 20).exhausted, true);
    assert.equal(plans.usageStatus("pro_monthly", 9999).remaining, null);
    assert.equal(plans.usageStatus("pro_yearly", 9999).exhausted, false);
  });

  /* ---- processor ---- */
  const capturedPayment = (over = {}) => ({
    id: "pay_ABC", order_id: "order_1", amount: 800, currency: "USD", status: "captured", method: "card", created_at: 1766653200, ...over,
  });

  await t("processor: captured payment activates Pro (test mode labelled)", async () => {
    const store = fakeStore();
    const out = await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment(), mode: "test" }, {}, NOW);
    assert.equal(out.outcome, "activated");
    assert.equal(out.mode, "test");
    const ent = await store.getEntitlement(UID);
    assert.equal(ent.plan, "pro_monthly");
    assert.equal(ent.status, "active");
    assert.equal(ent.current_period_end, "2027-01-24T10:00:00.000Z");
    assert.equal(plans.effectivePlan(ent, NOW), "pro_monthly");
    const pay = await store.findPaymentByRazorpayId("pay_ABC");
    assert.equal(pay.status, "captured");
    assert.equal(pay.mode, "test");
  });
  await t("processor: duplicate delivery does NOT extend twice", async () => {
    const store = fakeStore();
    const input = { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment(), mode: "test" };
    await processor.processCapturedPayment(store, input, {}, NOW);
    const again = await processor.processCapturedPayment(store, input, {}, NOW);
    assert.equal(again.outcome, "duplicate");
    const ent = await store.getEntitlement(UID);
    assert.equal(ent.current_period_end, "2027-01-24T10:00:00.000Z");
    assert.equal(store.payments.size, 1);
  });
  await t("processor: amount mismatch / non-captured status refused, nothing activated", async () => {
    const store = fakeStore();
    const bad = await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment({ amount: 100 }), mode: "test" }, {}, NOW);
    assert.equal(bad.outcome, "ignored");
    const auth = await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment({ status: "authorized" }), mode: "test" }, {}, NOW);
    assert.equal(auth.outcome, "ignored");
    assert.equal(await store.getEntitlement(UID), null);
    assert.equal(store.payments.size, 0);
  });
  await t("processor: renewal payment extends from current period end", async () => {
    const store = fakeStore();
    await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment(), mode: "test" }, {}, NOW);
    const later = new Date("2027-01-20T10:00:00.000Z");
    const out = await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_2", payment: capturedPayment({ id: "pay_DEF", order_id: "order_2" }), mode: "test" }, {}, later);
    assert.equal(out.outcome, "activated");
    assert.equal(out.periodEnd, "2027-02-23T10:00:00.000Z"); // Jan 24 + 30d
  });
  await t("processor: failed payment recorded, never activates; captured cannot be downgraded by late failure", async () => {
    const store = fakeStore();
    const failed = await processor.processFailedPayment(store,
      { orderId: "order_1", payment: capturedPayment({ id: "pay_F", status: "failed", error_description: "card declined", notes: { user_id: UID, plan: "pro_monthly" } }), mode: "test" });
    assert.equal(failed.outcome, "recorded");
    assert.equal((await store.findPaymentByOrderId("order_1")).status, "failed");
    assert.equal(await store.getEntitlement(UID), null);
    await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment({ id: "pay_F" }), mode: "test" }, {}, NOW);
    const lateFail = await processor.processFailedPayment(store,
      { orderId: "order_1", payment: capturedPayment({ id: "pay_F", status: "failed" }), mode: "test" });
    assert.equal(lateFail.outcome, "duplicate");
    assert.equal((await store.findPaymentByOrderId("order_1")).status, "captured");
  });
  await t("processor: refund of the source payment revokes entitlement", async () => {
    const store = fakeStore();
    await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment(), mode: "test" }, {}, NOW);
    const out = await processor.processRefund(store, { razorpayPaymentId: "pay_ABC", mode: "test" }, NOW);
    assert.equal(out.outcome, "recorded");
    const ent = await store.getEntitlement(UID);
    assert.equal(ent.status, "refunded");
    assert.equal(plans.effectivePlan(ent, NOW), "free");
  });
  await t("webhook dispatch: payment.captured activates via order notes; unknown order ignored", async () => {
    const store = fakeStore();
    const event = {
      event: "payment.captured",
      payload: { payment: { entity: capturedPayment({ id: "pay_WH", order_id: "order_wh", notes: { user_id: UID, plan: "pro_yearly", } }) } },
    };
    // yearly amount must match catalogue: adjust entity amount to 8000
    event.payload.payment.entity.amount = 8000;
    const out = await processor.processWebhookEvent(store, event, "test", { now: NOW });
    assert.equal(out.outcome, "activated");
    assert.equal(out.plan, "pro_yearly");
    const stray = await processor.processWebhookEvent(store,
      { event: "payment.captured", payload: { payment: { entity: capturedPayment({ id: "pay_X", order_id: "order_none" }) } } }, "test", { now: NOW });
    assert.equal(stray.outcome, "ignored");
    const unknown = await processor.processWebhookEvent(store, { event: "payout.processed", payload: {} }, "test", { now: NOW });
    assert.equal(unknown.outcome, "ignored");
  });
  await t("webhook dispatch: linked DB order wins over notes; mode comes from server config", async () => {
    const store = fakeStore();
    await store.insertPayment({
      user_id: UID, razorpay_payment_id: null, razorpay_order_id: "order_db", razorpay_subscription_id: null,
      plan: "pro_monthly", amount_cents: 800, currency: "USD", status: "created", mode: "live", method: null, failure_reason: null, webhook_event_id: null,
    });
    const out = await processor.processWebhookEvent(store, {
      event: "order.paid",
      payload: { payment: { entity: capturedPayment({ id: "pay_DB", order_id: "order_db", notes: { user_id: "someone-else", plan: "pro_yearly" } }) } },
    }, "live", { now: NOW });
    assert.equal(out.outcome, "activated");
    assert.equal(out.plan, "pro_monthly"); // DB row is authoritative
    assert.equal(out.mode, "live"); // server config mode, not payload
  });
  await t("subscription cancelled event revokes entitlement", async () => {
    const store = fakeStore();
    await processor.processCapturedPayment(store,
      { userId: UID, plan: "pro_monthly", orderId: "order_1", payment: capturedPayment(), mode: "test" }, {}, NOW);
    const out = await processor.processWebhookEvent(store, {
      event: "subscription.cancelled",
      payload: { subscription: { entity: { id: "sub_1", status: "cancelled", notes: { user_id: UID, plan: "pro_monthly" } } } },
    }, "test", { now: NOW });
    assert.equal(out.outcome, "recorded");
    assert.equal((await store.getEntitlement(UID)).status, "cancelled");
  });

  /* ---- razorpay REST client (injected fetch) ---- */
  await t("createRazorpayOrder posts server-side amount/notes with basic auth", async () => {
    const cfg = config.resolvePaymentConfig(FULL_TEST_ENV);
    let seen;
    const fakeFetch = async (url, init) => {
      seen = { url, init };
      return { ok: true, status: 200, json: async () => ({ id: "order_R1", amount: 800, currency: "USD", status: "created" }), text: async () => "" };
    };
    const order = await razorpay.createRazorpayOrder(cfg,
      { amountCents: 800, currency: "USD", receipt: "ff_x_1", notes: { user_id: UID, plan: "pro_monthly" } }, fakeFetch);
    assert.equal(order.id, "order_R1");
    assert.match(seen.url, /api\.razorpay\.com\/v1\/orders$/);
    const body = JSON.parse(seen.init.body);
    assert.equal(body.amount, 800);
    assert.equal(body.notes.user_id, UID);
    assert.match(seen.init.headers.Authorization, /^Basic /);
  });
  await t("createRazorpayOrder surfaces provider failures (no fake order)", async () => {
    const cfg = config.resolvePaymentConfig(FULL_TEST_ENV);
    const fakeFetch = async () => ({ ok: false, status: 400, json: async () => ({}), text: async () => "bad request" });
    await assert.rejects(
      razorpay.createRazorpayOrder(cfg, { amountCents: 800, currency: "USD", receipt: "r", notes: {} }, fakeFetch),
      /order creation failed \(400\)/
    );
  });

  console.log(`\nAll ${passed} payment-layer checks passed.`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
