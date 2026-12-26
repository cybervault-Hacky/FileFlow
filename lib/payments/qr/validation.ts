/**
 * Validation helpers for QR payment operations. Pure, client-safe and unit-testable.
 */

import { isPaidPlan, type PaidPlanId } from "../plans";

export interface UtrValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Validates a UPI Transaction Reference / UTR.
 * Must be 6–32 characters, alphanumeric (standard UPI UTRs are 12 digits).
 * Rejects pure placeholder strings (e.g. all zeros, all ones).
 */
export function validateUtr(raw: unknown): UtrValidationResult {
  if (typeof raw !== "string") {
    return { valid: false, normalized: "", error: "Transaction reference is required." };
  }
  const normalized = raw.trim().toUpperCase().replace(/[\s-]/g, "");

  if (!normalized) {
    return { valid: false, normalized: "", error: "Transaction reference cannot be empty." };
  }
  if (normalized.length < 6) {
    return { valid: false, normalized, error: "Transaction reference is too short (minimum 6 characters)." };
  }
  if (normalized.length > 32) {
    return { valid: false, normalized, error: "Transaction reference is too long (maximum 32 characters)." };
  }
  if (!/^[A-Z0-9]+$/.test(normalized)) {
    return { valid: false, normalized, error: "Transaction reference must contain only letters and numbers." };
  }

  // Reject obvious junk / dummy placeholders
  if (/^0+$/.test(normalized) || /^1+$/.test(normalized) || normalized === "123456789012" || normalized === "TEST") {
    return { valid: false, normalized, error: "Please enter a genuine transaction reference from your payment app." };
  }

  return { valid: true, normalized };
}

/**
 * Generates a collision-resistant unique order ID for QR transactions.
 * Format: FF-ORD-YYYYMMDD-XXXXXX
 */
export function generateOrderId(prefix = "FF-ORD"): string {
  const d = new Date();
  const dateStr = d.toISOString().slice(0, 10).replace(/-/g, "");
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let rand = "";
  for (let i = 0; i < 6; i++) {
    rand += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}-${dateStr}-${rand}`;
}

export function validatePlanId(plan: unknown): plan is PaidPlanId {
  return typeof plan === "string" && isPaidPlan(plan);
}

export function isOrderExpired(expiresAt: string | Date, now: Date = new Date()): boolean {
  const exp = typeof expiresAt === "string" ? new Date(expiresAt) : expiresAt;
  return Number.isNaN(exp.getTime()) || exp.getTime() <= now.getTime();
}

export function sanitizeRejectionReason(reason: unknown): { valid: boolean; text: string; error?: string } {
  if (typeof reason !== "string") {
    return { valid: false, text: "", error: "A rejection reason is required." };
  }
  const text = reason.trim().replace(/\s+/g, " ");
  if (text.length < 3) {
    return { valid: false, text, error: "Please provide a clear rejection reason (at least 3 characters)." };
  }
  if (text.length > 500) {
    return { valid: true, text: text.slice(0, 500) };
  }
  return { valid: true, text };
}

export function sanitizeAdminNotes(notes: unknown): string | null {
  if (typeof notes !== "string") return null;
  const trimmed = notes.trim().replace(/\s+/g, " ");
  return trimmed.length > 0 ? trimmed.slice(0, 1000) : null;
}
