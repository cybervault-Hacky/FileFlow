/**
 * Minimal Razorpay REST client + signature verification (server-only).
 * Implemented with fetch + node:crypto so no SDK dependency is added.
 * The fetch function is injectable for unit tests.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentConfig } from "./config";
import type { RazorpayPaymentEntity } from "./types";

const API_BASE = "https://api.razorpay.com/v1";

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

type FetchFn = typeof fetch;

function authHeader(cfg: Pick<PaymentConfig, "keyId" | "keySecret">): string {
  return "Basic " + Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64");
}

export async function createRazorpayOrder(
  cfg: PaymentConfig,
  input: { amountCents: number; currency: string; receipt: string; notes: Record<string, string> },
  fetchFn: FetchFn = fetch
): Promise<RazorpayOrder> {
  const res = await fetchFn(`${API_BASE}/orders`, {
    method: "POST",
    headers: {
      Authorization: authHeader(cfg),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: input.amountCents,
      currency: input.currency,
      receipt: input.receipt,
      notes: input.notes,
      payment_capture: 1,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Razorpay order creation failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = (await res.json()) as RazorpayOrder;
  if (!data?.id) throw new Error("Razorpay order creation returned no order id");
  return data;
}

export async function fetchRazorpayPayment(
  cfg: PaymentConfig,
  paymentId: string,
  fetchFn: FetchFn = fetch
): Promise<RazorpayPaymentEntity> {
  const res = await fetchFn(`${API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
    headers: { Authorization: authHeader(cfg) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Razorpay payment fetch failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return (await res.json()) as RazorpayPaymentEntity;
}

export function hmacSha256Hex(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

function safeEqualHex(expectedHex: string, provided: string): boolean {
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(String(provided ?? ""), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Checkout handler signature: HMAC_SHA256(order_id + "|" + payment_id). */
export function verifyCheckoutSignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!input.keySecret || !input.orderId || !input.paymentId || !input.signature) return false;
  const expected = hmacSha256Hex(input.keySecret, `${input.orderId}|${input.paymentId}`);
  return safeEqualHex(expected, input.signature);
}

/** Webhook signature over the EXACT raw request body string. */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  webhookSecret: string
): boolean {
  if (!webhookSecret || !signatureHeader || !rawBody) return false;
  const expected = hmacSha256Hex(webhookSecret, rawBody);
  return safeEqualHex(expected, signatureHeader);
}
