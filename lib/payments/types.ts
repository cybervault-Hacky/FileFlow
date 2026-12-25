/** Row shapes for the payments tables (see migrations). Client-safe types. */
import type { PaidPlanId, PaymentMode } from "./plans";

export type PaymentStatus =
  | "created"
  | "authorized"
  | "captured"
  | "failed"
  | "refunded"
  | "partially_refunded";

export type SubscriptionStatus =
  | "pending"
  | "active"
  | "cancelled"
  | "completed"
  | "expired"
  | "refunded";

export type EntitlementStatus = "active" | "expired" | "cancelled" | "refunded";

export interface PaymentRow {
  id: string;
  user_id: string;
  razorpay_payment_id: string | null;
  razorpay_order_id: string;
  razorpay_subscription_id: string | null;
  plan: PaidPlanId;
  amount_cents: number;
  currency: string;
  status: PaymentStatus;
  mode: PaymentMode;
  method: string | null;
  failure_reason: string | null;
  webhook_event_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionRow {
  id: string;
  user_id: string;
  razorpay_subscription_id: string | null;
  plan: PaidPlanId;
  status: SubscriptionStatus;
  mode: PaymentMode;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  created_at: string;
  updated_at: string;
}

export interface EntitlementRow {
  user_id: string;
  plan: string;
  status: EntitlementStatus;
  mode: PaymentMode | null;
  current_period_start: string | null;
  current_period_end: string | null;
  source_payment_id: string | null;
  updated_at: string;
}

export interface UsageRecordRow {
  id: string;
  user_id: string;
  tool_type: string;
  recorded_at: string;
}

export type PaymentInsert = Omit<PaymentRow, "id" | "created_at" | "updated_at">;
export type SubscriptionInsert = Omit<SubscriptionRow, "id" | "created_at" | "updated_at">;
export type EntitlementInsert = EntitlementRow;

/**
 * Persistence port used by the payment processor. The Supabase
 * implementation lives in ./store (server-only, service-role client);
 * unit tests inject an in-memory fake enforcing the same uniqueness rules
 * as the SQL schema (unique razorpay_payment_id / razorpay_order_id).
 * Implementations must throw an error with `code === "23505"` on unique
 * violations so the processor can treat redeliveries as duplicates.
 */
export interface PaymentStore {
  findPaymentByRazorpayId(razorpayPaymentId: string): Promise<PaymentRow | null>;
  findPaymentByOrderId(orderId: string): Promise<PaymentRow | null>;
  findPaymentById(id: string): Promise<PaymentRow | null>;
  insertPayment(row: PaymentInsert): Promise<PaymentRow>;
  updatePayment(id: string, patch: Partial<PaymentInsert>): Promise<void>;
  getEntitlement(userId: string): Promise<EntitlementRow | null>;
  upsertSubscription(row: SubscriptionInsert): Promise<SubscriptionRow>;
  findSubscriptionByRazorpayId(id: string): Promise<SubscriptionRow | null>;
  upsertEntitlement(row: EntitlementInsert): Promise<void>;
  countUsageSince(userId: string, sinceIso: string): Promise<number>;
  insertUsage(userId: string, toolType: string): Promise<void>;
}

/** Razorpay webhook/payment payload pieces the processor understands. */
export interface RazorpayPaymentEntity {
  id: string;
  order_id?: string | null;
  subscription_id?: string | null;
  amount?: number;
  currency?: string;
  status?: string;
  method?: string;
  created_at?: number; // unix seconds
  error_description?: string | null;
  notes?: Record<string, unknown> | null;
}

export interface RazorpaySubscriptionEntity {
  id: string;
  status?: string;
  current_start?: number; // unix seconds
  current_end?: number; // unix seconds
  notes?: Record<string, unknown> | null;
}

export interface RazorpayWebhookEvent {
  event: string;
  payload?: {
    payment?: { entity?: RazorpayPaymentEntity };
    order?: { entity?: { id?: string; amount?: number; currency?: string; notes?: Record<string, unknown> | null } };
    refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
    subscription?: { entity?: RazorpaySubscriptionEntity };
  };
  created_at?: number;
}
