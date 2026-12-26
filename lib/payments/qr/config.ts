/**
 * Server-side QR Payment configuration resolver.
 *
 * Enforces PAYMENT_TEST_MODE, pricing rules, and safe public exposure.
 * Never exposes sensitive secrets to the client.
 */

import type { QrPaymentConfig, PublicQrConfig, QrAvailability } from "./types";
import { PLANS, type PaidPlanId } from "../plans";
import * as fs from "node:fs";
import * as path from "node:path";

export const DEFAULT_TEST_PRO_PRICE_INR = 1; // ₹1 Test Price requirement
export const DEFAULT_LIVE_PRO_PRICE_INR = 699; // Standard Pro monthly INR price
export const DEFAULT_ACCOUNT_DISPLAY_LABEL = "FileFlow Subscription";
export const DEFAULT_PAYMENT_INSTRUCTIONS =
  "Scan this QR code using any UPI app (GPay, PhonePe, Paytm, FamPay, etc.). Complete the exact payment and enter the 12-digit UPI reference number / UTR below.";
export const GLOBAL_QR_STATIC_PATH = "/payments/payment-qr.jpg";

export function getGlobalConfiguredQrPath(): string | null {
  try {
    const fullPath = path.join(process.cwd(), "public", "payments", "payment-qr.jpg");
    if (fs.existsSync(fullPath)) {
      return GLOBAL_QR_STATIC_PATH;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export interface ServerQrEnv {
  paymentTestMode?: string;
  allowedTestEmails?: string[];
  livePaymentEnabled?: string;
}

export function readServerQrEnv(env: NodeJS.ProcessEnv = process.env): ServerQrEnv {
  return {
    paymentTestMode: env.PAYMENT_TEST_MODE,
    allowedTestEmails: (env.PAYMENT_TEST_AUTHORIZED_EMAILS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    livePaymentEnabled: env.LIVE_PAYMENT_ENABLED,
  };
}

/** In-memory state fallback for development and testing environments */
let memoryConfig: QrPaymentConfig = {
  id: "default",
  isEnabled: true,
  availability: "active",
  qrImageUrl: null, // Initial empty placeholder state
  accountDisplayLabel: DEFAULT_ACCOUNT_DISPLAY_LABEL,
  paymentInstructions: DEFAULT_PAYMENT_INSTRUCTIONS,
  testModeEnabled: true, // Default to true for safe test pricing
  testProPriceInr: DEFAULT_TEST_PRO_PRICE_INR,
  liveProPriceInr: DEFAULT_LIVE_PRO_PRICE_INR,
  currency: "INR",
  allowedTestEmails: [],
  updatedBy: null,
  updatedAt: new Date().toISOString(),
};

export function getMemoryQrConfig(): QrPaymentConfig {
  return { ...memoryConfig };
}

export function setMemoryQrConfig(patch: Partial<QrPaymentConfig>): QrPaymentConfig {
  memoryConfig = {
    ...memoryConfig,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  return memoryConfig;
}

export function resetMemoryQrConfig(): void {
  memoryConfig = {
    id: "default",
    isEnabled: true,
    availability: "active",
    qrImageUrl: null,
    accountDisplayLabel: DEFAULT_ACCOUNT_DISPLAY_LABEL,
    paymentInstructions: DEFAULT_PAYMENT_INSTRUCTIONS,
    testModeEnabled: true,
    testProPriceInr: DEFAULT_TEST_PRO_PRICE_INR,
    liveProPriceInr: DEFAULT_LIVE_PRO_PRICE_INR,
    currency: "INR",
    allowedTestEmails: [],
    updatedBy: null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Resolves the effective public configuration.
 * When testMode is active, the Pro Monthly price is ₹1 INR ("TEST PRICE — ₹1").
 */
export function resolvePublicQrConfig(
  rawConfig: QrPaymentConfig,
  env: ServerQrEnv = readServerQrEnv()
): PublicQrConfig {
  const isEnvTest = env.paymentTestMode !== "false";
  const isTestMode = rawConfig.testModeEnabled && isEnvTest;
  const configured = Boolean(rawConfig.qrImageUrl && rawConfig.qrImageUrl.trim().length > 0);

  const proPrice = isTestMode ? rawConfig.testProPriceInr : rawConfig.liveProPriceInr;
  const currency = rawConfig.currency || "INR";

  return {
    configured,
    isEnabled: rawConfig.isEnabled && rawConfig.availability === "active",
    availability: rawConfig.availability,
    qrImageUrl: rawConfig.qrImageUrl,
    accountDisplayLabel: rawConfig.accountDisplayLabel,
    paymentInstructions: rawConfig.paymentInstructions,
    testMode: isTestMode,
    proMonthlyPrice: proPrice,
    currency,
    plans: [
      {
        id: "pro_monthly",
        label: isTestMode ? "Pro Monthly (TEST PRICE — ₹1)" : "Pro Monthly",
        amount: proPrice,
        currency,
        periodDays: PLANS.pro_monthly.periodDays ?? 30,
        testPrice: isTestMode,
      },
      {
        id: "pro_yearly",
        label: isTestMode ? "Pro Yearly (TEST PRICE — ₹10)" : "Pro Yearly",
        amount: isTestMode ? proPrice * 10 : rawConfig.liveProPriceInr * 10,
        currency,
        periodDays: PLANS.pro_yearly.periodDays ?? 365,
        testPrice: isTestMode,
      },
      {
        id: "team_monthly",
        label: isTestMode ? "Team Monthly (TEST PRICE — ₹3)" : "Team Monthly",
        amount: isTestMode ? proPrice * 3 : Math.round(rawConfig.liveProPriceInr * 3),
        currency,
        periodDays: PLANS.team_monthly?.periodDays ?? 30,
        testPrice: isTestMode,
      },
      {
        id: "team_yearly",
        label: isTestMode ? "Team Yearly (TEST PRICE — ₹30)" : "Team Yearly",
        amount: isTestMode ? proPrice * 30 : Math.round(rawConfig.liveProPriceInr * 30),
        currency,
        periodDays: PLANS.team_yearly?.periodDays ?? 365,
        testPrice: isTestMode,
      },
    ],
  };
}
