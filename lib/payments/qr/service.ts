/**
 * Business service layer for the FileFlow QR-Based Payment System.
 * Enforces atomic state transitions, idempotent activations,
 * security boundaries, and strict non-self-approval rules.
 */

import type { QrPaymentStore } from "./store";
import type {
  QrPaymentOrder,
  CreateOrderParams,
  SubmitPaymentParams,
  VerifyPaymentParams,
  RejectPaymentParams,
  QrPaymentOutcome,
} from "./types";
import {
  generateOrderId,
  validateUtr,
  validatePlanId,
  isOrderExpired,
  sanitizeRejectionReason,
  sanitizeAdminNotes,
} from "./validation";
import { resolvePublicQrConfig, readServerQrEnv } from "./config";
import { PLANS, type PaidPlanId } from "../plans";

export const ORDER_EXPIRY_MINUTES = 30;

export class QrPaymentService {
  constructor(private store: QrPaymentStore) {}

  /**
   * Initializes a genuine QR payment order with a unique order ID.
   */
  async createOrder(params: CreateOrderParams): Promise<{ ok: boolean; order?: QrPaymentOrder; error?: string }> {
    if (!validatePlanId(params.plan)) {
      return { ok: false, error: "Invalid membership plan selected." };
    }

    const rawConfig = await this.store.getConfig();
    const publicConfig = resolvePublicQrConfig(rawConfig);

    if (!publicConfig.isEnabled || publicConfig.availability !== "active") {
      return {
        ok: false,
        error:
          publicConfig.availability === "maintenance"
            ? "QR payments are temporarily undergoing scheduled maintenance. Please try again soon."
            : "QR payments are not enabled at this time.",
      };
    }

    const isTestMode = publicConfig.testMode;
    const mode = isTestMode ? "test" : "live";

    // Test mode restricts pricing to ₹1 INR for Pro Monthly
    let amount: number;
    if (params.plan === "pro_monthly") {
      amount = isTestMode ? rawConfig.testProPriceInr : rawConfig.liveProPriceInr;
    } else if (params.plan === "pro_yearly") {
      amount = isTestMode ? rawConfig.testProPriceInr * 10 : rawConfig.liveProPriceInr * 10;
    } else if (params.plan === "team_monthly") {
      amount = isTestMode ? rawConfig.testProPriceInr * 3 : Math.round(rawConfig.liveProPriceInr * 3);
    } else if (params.plan === "team_yearly") {
      amount = isTestMode ? rawConfig.testProPriceInr * 30 : Math.round(rawConfig.liveProPriceInr * 30);
    } else {
      amount = isTestMode ? rawConfig.testProPriceInr : rawConfig.liveProPriceInr;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + ORDER_EXPIRY_MINUTES * 60 * 1000);
    const orderId = generateOrderId();

    const order: QrPaymentOrder = {
      id: crypto.randomUUID ? crypto.randomUUID() : `order-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      orderId,
      userId: params.userId,
      userEmail: params.userEmail ?? null,
      plan: params.plan,
      amount,
      currency: rawConfig.currency || "INR",
      status: "awaiting_payment",
      mode,
      transactionReference: null,
      paymentMethod: "upi_qr",
      verificationSource: null,
      verifiedBy: null,
      verifiedAt: null,
      rejectionReason: null,
      adminNotes: null,
      expiresAt: expiresAt.toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const created = await this.store.createOrder(order);
    return { ok: true, order: created };
  }

  /**
   * User submits their UTR / transaction reference after scanning the QR.
   * Never automatically activates membership; transitions to manual_review or submitted.
   */
  async submitPayment(params: SubmitPaymentParams): Promise<QrPaymentOutcome> {
    const order = await this.store.findOrderByOrderId(params.orderId);
    if (!order) {
      return { ok: false, status: "not_started", message: "Order not found." };
    }

    if (order.userId !== params.userId) {
      return { ok: false, status: order.status, message: "Unauthorized: this order belongs to another account." };
    }

    if (order.status === "successful") {
      return { ok: true, status: "successful", message: "This order has already been verified and activated." };
    }

    if (isOrderExpired(order.expiresAt)) {
      await this.store.updateOrder(order.id, { status: "expired" });
      return { ok: false, status: "expired", message: "This payment request has expired. Please initiate a new order." };
    }

    const utrCheck = validateUtr(params.transactionReference);
    if (!utrCheck.valid) {
      return { ok: false, status: order.status, message: utrCheck.error };
    }

    // Check uniqueness: has this UTR already been used?
    const existing = await this.store.findOrderByTransactionRef(utrCheck.normalized);
    if (existing && existing.id !== order.id) {
      return {
        ok: false,
        status: order.status,
        message: "This transaction reference has already been submitted for another order. Each transaction can only be used once.",
      };
    }

    // Set genuine status: manual_review (since consumer FamPay lacks an automated merchant API)
    const updated = await this.store.updateOrder(order.id, {
      transactionReference: utrCheck.normalized,
      status: "manual_review",
    });

    return {
      ok: true,
      status: "manual_review",
      order: updated,
      message:
        "Transaction reference submitted successfully. Your payment is queued for verification against the merchant bank statement.",
    };
  }

  /**
   * Verified by Developer or official Provider Webhook.
   * Activates membership atomically and enforces non-self-approval rule.
   */
  async verifyPayment(params: VerifyPaymentParams): Promise<QrPaymentOutcome> {
    const order = await this.store.findOrderByOrderId(params.orderId);
    if (!order) {
      return { ok: false, status: "not_started", message: "Order not found." };
    }

    // Security check: Developer must not approve their own payment
    if (params.actorId === order.userId) {
      return {
        ok: false,
        status: order.status,
        message: "Security violation: you cannot approve your own payment request.",
      };
    }

    // Idempotent guard
    if (order.status === "successful") {
      return { ok: true, status: "successful", message: "Payment was already verified and active.", order };
    }

    if (!order.transactionReference) {
      return {
        ok: false,
        status: order.status,
        message: "Cannot verify an order without a submitted transaction reference / UTR.",
      };
    }

    const verificationSource = params.verificationSource || "developer_manual_review";
    const notes = sanitizeAdminNotes(params.adminNotes);
    const now = new Date();

    const planDef = PLANS[order.plan];
    const periodDays = planDef.periodDays ?? (order.plan === "pro_yearly" ? 365 : 30);

    // Activate membership atomically
    const activation = await this.store.activateMembership({
      userId: order.userId,
      plan: order.plan,
      periodDays,
      mode: order.mode,
      sourceOrderId: order.orderId,
    });

    const updated = await this.store.updateOrder(order.id, {
      status: "successful",
      verifiedBy: params.actorId,
      verifiedAt: now.toISOString(),
      verificationSource,
      adminNotes: notes,
    });

    // Send in-app notification to the customer
    await this.store.recordNotification({
      userId: order.userId,
      type: "payment_verified",
      title: "FileFlow Pro Activated",
      body: `Your payment (${order.transactionReference}) for ${planDef.label} has been verified. Unlimited conversions are now unlocked!`,
      link: "/app/settings",
    });

    // Append-only audit record
    await this.store.recordAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: "payment_verify",
      targetUserId: order.userId,
      targetEmail: order.userEmail,
      details: {
        orderId: order.orderId,
        transactionReference: order.transactionReference,
        plan: order.plan,
        amount: order.amount,
        mode: order.mode,
        verificationSource,
        periodEnd: activation.periodEnd,
      },
    });

    return {
      ok: true,
      status: "successful",
      order: updated,
      periodEnd: activation.periodEnd,
      message: "Payment successfully verified and Pro membership activated.",
    };
  }

  /**
   * Rejects an invalid submission with a verified reason.
   */
  async rejectPayment(params: RejectPaymentParams): Promise<QrPaymentOutcome> {
    const order = await this.store.findOrderByOrderId(params.orderId);
    if (!order) {
      return { ok: false, status: "not_started", message: "Order not found." };
    }

    if (order.status === "successful") {
      return {
        ok: false,
        status: "successful",
        message: "Cannot reject an already verified and activated order.",
      };
    }

    const reasonSanitized = sanitizeRejectionReason(params.reason);
    if (!reasonSanitized.valid) {
      return { ok: false, status: order.status, message: reasonSanitized.error };
    }

    const now = new Date();
    const updated = await this.store.updateOrder(order.id, {
      status: "failed",
      rejectionReason: reasonSanitized.text,
      verifiedBy: params.actorId,
      verifiedAt: now.toISOString(),
      verificationSource: "developer_manual_review",
    });

    // Notify user of rejection with clear reason
    await this.store.recordNotification({
      userId: order.userId,
      type: "payment_rejected",
      title: "Payment Verification Notice",
      body: `Your payment verification for order ${order.orderId} could not be confirmed: ${reasonSanitized.text}`,
      link: "/app/checkout",
    });

    // Append-only audit record
    await this.store.recordAuditLog({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: "payment_reject",
      targetUserId: order.userId,
      targetEmail: order.userEmail,
      reason: reasonSanitized.text,
      details: {
        orderId: order.orderId,
        transactionReference: order.transactionReference,
        plan: order.plan,
        amount: order.amount,
      },
    });

    return {
      ok: true,
      status: "failed",
      order: updated,
      message: `Payment rejected: ${reasonSanitized.text}`,
    };
  }

  /**
   * User cancels an uncompleted order.
   */
  async cancelPayment(orderId: string, userId: string): Promise<QrPaymentOutcome> {
    const order = await this.store.findOrderByOrderId(orderId);
    if (!order) return { ok: false, status: "not_started", message: "Order not found." };
    if (order.userId !== userId) return { ok: false, status: order.status, message: "Unauthorized." };

    if (order.status === "successful") {
      return { ok: false, status: "successful", message: "Cannot cancel a completed payment." };
    }

    const updated = await this.store.updateOrder(order.id, { status: "cancelled" });
    return { ok: true, status: "cancelled", order: updated };
  }

  /**
   * Retrieves order status for polling and status display.
   */
  async getOrderStatus(
    orderId: string,
    callerUserId: string,
    isDeveloper = false
  ): Promise<{ ok: boolean; order?: QrPaymentOrder; error?: string }> {
    const order = await this.store.findOrderByOrderId(orderId);
    if (!order) return { ok: false, error: "Order not found." };

    if (!isDeveloper && order.userId !== callerUserId) {
      return { ok: false, error: "Unauthorized." };
    }

    // Auto-expire check
    if (order.status === "awaiting_payment" && isOrderExpired(order.expiresAt)) {
      const updated = await this.store.updateOrder(order.id, { status: "expired" });
      return { ok: true, order: updated };
    }

    return { ok: true, order };
  }
}
