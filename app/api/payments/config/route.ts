import { NextResponse } from "next/server";
import { getPaymentConfig, getPlans } from "@/lib/payments/config";

/**
 * Public payment configuration for the checkout UI.
 * Returns ONLY client-safe values: mode, the publishable Razorpay key id
 * (when payments are configured), and the plan catalogue. Secrets are
 * never included. When payments are disabled this still answers 200 with
 * mode:"disabled" so the UI can show its calm "launching soon" state.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = getPaymentConfig();
  const plans = getPlans();
  return NextResponse.json({
    mode: cfg.mode,
    keyId: cfg.mode === "disabled" ? "" : cfg.keyId,
    plans: [plans.pro_monthly, plans.pro_yearly].map((p) => ({
      id: p.id,
      label: p.label,
      amountCents: p.amountCents,
      currency: p.currency,
      periodDays: p.periodDays,
    })),
    freeDailyLimit: plans.free.dailyLimit,
  });
}
