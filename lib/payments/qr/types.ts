/**
 * Core type definitions for the FileFlow QR-Based Payment System.
 *
 * Implements genuine, verifiable payment states with strict typing:
 * - not_started: Order initialized or viewed
 * - awaiting_payment: Order created with unique reference, QR shown, awaiting user payment
 * - submitted: User entered their UTR / transaction reference, submitted for checking
 * - verifying: Automated provider API or webhook check in flight
 * - successful: Payment confirmed against official merchant source, Pro activated
 * - failed: Transaction rejected, invalid reference, or amount mismatch
 * - expired: Window elapsed without confirmed payment
 * - cancelled: Cancelled by user before payment
 * - manual_review: Queued for Developer review against official merchant statement
 */

import type { PaidPlanId, PaymentMode } from "../plans";

export type QrPaymentStatus =
  | "not_started"
  | "awaiting_payment"
  | "submitted"
  | "verifying"
  | "successful"
  | "failed"
  | "expired"
  | "cancelled"
  | "manual_review";

export type QrAvailability = "active" | "maintenance" | "disabled";

export type QrVerificationSource =
  | "provider_webhook"
  | "provider_api"
  | "developer_manual_review";

export interface QrPaymentConfig {
  id: string;
  isEnabled: boolean;
  availability: QrAvailability;
  qrImageUrl: string | null;
  accountDisplayLabel: string;
  paymentInstructions: string;
  testModeEnabled: boolean;
  testProPriceInr: number;
  liveProPriceInr: number;
  currency: string;
  allowedTestEmails: string[];
  updatedBy: string | null;
  updatedAt: string;
}

export interface PublicQrConfig {
  configured: boolean;
  isEnabled: boolean;
  availability: QrAvailability;
  qrImageUrl: string | null;
  accountDisplayLabel: string;
  paymentInstructions: string;
  testMode: boolean;
  proMonthlyPrice: number;
  currency: string;
  plans: Array<{
    id: PaidPlanId;
    label: string;
    amount: number;
    currency: string;
    periodDays: number;
    testPrice: boolean;
  }>;
}

export interface QrPaymentOrder {
  id: string;
  orderId: string;
  userId: string;
  userEmail: string | null;
  plan: PaidPlanId;
  amount: number;
  currency: string;
  status: QrPaymentStatus;
  mode: PaymentMode;
  transactionReference: string | null;
  paymentMethod: string;
  verificationSource: QrVerificationSource | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  adminNotes: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderParams {
  userId: string;
  userEmail?: string | null;
  plan: PaidPlanId;
}

export interface SubmitPaymentParams {
  orderId: string;
  userId: string;
  transactionReference: string;
}

export interface VerifyPaymentParams {
  orderId: string;
  actorId: string;
  actorEmail: string;
  verificationSource?: QrVerificationSource;
  adminNotes?: string;
}

export interface RejectPaymentParams {
  orderId: string;
  actorId: string;
  actorEmail: string;
  reason: string;
}

export interface QrPaymentOutcome {
  ok: boolean;
  status: QrPaymentStatus;
  message?: string;
  order?: QrPaymentOrder;
  periodEnd?: string;
}

export const QR_STATUS_LABELS: Record<QrPaymentStatus, string> = {
  not_started: "Not Started",
  awaiting_payment: "Awaiting Payment",
  submitted: "Submitted for Verification",
  verifying: "Verifying Transaction",
  successful: "Payment Verified",
  failed: "Payment Failed",
  expired: "Request Expired",
  cancelled: "Cancelled",
  manual_review: "Manual Review Required",
};

export const QR_STATUS_DESCRIPTIONS: Record<QrPaymentStatus, string> = {
  not_started: "Payment has not been initiated.",
  awaiting_payment: "Scan the QR code and complete payment in your UPI app.",
  submitted: "Transaction reference received. Queued for verification against merchant records.",
  verifying: "Verification in progress with the payment provider.",
  successful: "Your payment has been verified and your Pro membership is active.",
  failed: "This payment could not be verified or was rejected.",
  expired: "The payment window for this order has expired. Please start a new request.",
  cancelled: "This payment request was cancelled.",
  manual_review: "Transaction reference queued for Developer review against official merchant records.",
};
