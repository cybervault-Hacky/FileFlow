/**
 * Server-side payment configuration. NEVER import from client code:
 * this module reads RAZORPAY_KEY_SECRET / RAZORPAY_WEBHOOK_SECRET /
 * SUPABASE_SERVICE_ROLE_KEY from the server environment (Vercel env vars
 * in production, .env.local locally — both gitignored/server-only).
 * The Razorpay KEY_ID is the publishable half of the keypair and is the
 * only value ever returned to the browser (by /api/payments/config).
 *
 * Mode resolution (fail-closed):
 *   - "live"     only when LIVE_PAYMENT_ENABLED=true AND a live key
 *                (rzp_live_…) plus every credential is present.
 *   - "test"     when test credentials (rzp_test_…) are fully present.
 *   - "disabled" otherwise — endpoints answer with a clear
 *                payments_not_configured state, never a payment error,
 *                and no Pro entitlement can be activated.
 * Missing credentials therefore can never produce a production payment
 * error or a fake success.
 */
import { resolvePlans, type PlanOverrides } from "./plans";

export type PaymentModeResolved = "disabled" | "test" | "live";

export interface PaymentEnv {
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  appUrl?: string;
  livePaymentEnabled?: string;
  serviceRoleKey?: string;
  planOverrides?: PlanOverrides;
}

export interface PaymentConfig {
  mode: PaymentModeResolved;
  /** Publishable key id (safe for checkout.js). Empty when disabled. */
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  appUrl: string;
  liveFlagEnabled: boolean;
  /** Human-readable reasons payments are disabled (for docs/support, safe to show). */
  disabledReasons: string[];
}

function parseCents(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
}

export function readPaymentEnv(env: NodeJS.ProcessEnv = process.env): PaymentEnv {
  return {
    razorpayKeyId: env.RAZORPAY_KEY_ID || undefined,
    razorpayKeySecret: env.RAZORPAY_KEY_SECRET || undefined,
    razorpayWebhookSecret: env.RAZORPAY_WEBHOOK_SECRET || undefined,
    appUrl: env.NEXT_PUBLIC_APP_URL || undefined,
    livePaymentEnabled: env.LIVE_PAYMENT_ENABLED || undefined,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || undefined,
    planOverrides: {
      monthlyAmountCents: parseCents(env.PAYMENT_AMOUNT_PRO_MONTHLY_CENTS),
      yearlyAmountCents: parseCents(env.PAYMENT_AMOUNT_PRO_YEARLY_CENTS),
      currency: env.PAYMENT_CURRENCY || undefined,
      freeDailyLimit: parseCents(env.USAGE_FREE_DAILY_LIMIT),
    },
  };
}

export function resolvePaymentConfig(env: PaymentEnv): PaymentConfig {
  const keyId = env.razorpayKeyId ?? "";
  const keySecret = env.razorpayKeySecret ?? "";
  const webhookSecret = env.razorpayWebhookSecret ?? "";
  const appUrl = env.appUrl ?? "";
  const liveFlagEnabled = env.livePaymentEnabled === "true";

  const reasons: string[] = [];
  if (!keyId) reasons.push("RAZORPAY_KEY_ID is not set");
  if (!keySecret) reasons.push("RAZORPAY_KEY_SECRET is not set");
  if (!webhookSecret) reasons.push("RAZORPAY_WEBHOOK_SECRET is not set");
  if (!appUrl) reasons.push("NEXT_PUBLIC_APP_URL is not set");
  if (!env.serviceRoleKey) reasons.push("SUPABASE_SERVICE_ROLE_KEY is not set (server-side writes)");
  if (!liveFlagEnabled) reasons.push("LIVE_PAYMENT_ENABLED is not true (live payments stay off until guardian approval)");

  const hasAllCredentials = Boolean(keyId && keySecret && webhookSecret && appUrl && env.serviceRoleKey);
  const isLiveKey = keyId.startsWith("rzp_live_");
  const isTestKey = keyId.startsWith("rzp_test_");

  let mode: PaymentModeResolved = "disabled";
  if (hasAllCredentials && liveFlagEnabled && isLiveKey) {
    mode = "live";
  } else if (hasAllCredentials && isTestKey) {
    mode = "test";
  } else if (!isLiveKey && !isTestKey && keyId) {
    reasons.push("RAZORPAY_KEY_ID must start with rzp_test_ or rzp_live_");
  }
  if (mode === "live" && isLiveKey) reasons.length = 0;

  return {
    mode,
    keyId: mode === "disabled" ? "" : keyId,
    keySecret,
    webhookSecret,
    appUrl,
    liveFlagEnabled,
    disabledReasons: reasons,
  };
}

/** Current server config from the real environment. */
export function getPaymentConfig(): PaymentConfig {
  return resolvePaymentConfig(readPaymentEnv());
}

/** Plan catalogue with environment overrides applied (server-side). */
export function getPlans() {
  return resolvePlans(readPaymentEnv().planOverrides);
}

export function isPaymentsEnabled(cfg: PaymentConfig): boolean {
  return cfg.mode !== "disabled";
}
