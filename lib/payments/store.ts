/**
 * Supabase implementation of PaymentStore (server-only).
 * Uses the service-role client: payments/subscriptions/entitlements have
 * owner-SELECT-only RLS, so every write here happens after server-side
 * payment verification (webhook signature or checkout signature +
 * Razorpay fetch). Never import from client code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  EntitlementInsert,
  EntitlementRow,
  PaymentInsert,
  PaymentRow,
  PaymentStore,
  SubscriptionInsert,
  SubscriptionRow,
} from "./types";

function rethrow(error: { code?: string; message?: string } | null): void {
  if (error) {
    const err = new Error(error.message || "supabase error") as Error & { code?: string };
    if (error.code) err.code = error.code;
    throw err;
  }
}

export function createSupabasePaymentStore(client: SupabaseClient): PaymentStore {
  return {
    async findPaymentByRazorpayId(razorpayPaymentId) {
      const { data, error } = await client
        .from("payments")
        .select("*")
        .eq("razorpay_payment_id", razorpayPaymentId)
        .maybeSingle();
      rethrow(error);
      return (data as PaymentRow | null) ?? null;
    },
    async findPaymentByOrderId(orderId) {
      const { data, error } = await client
        .from("payments")
        .select("*")
        .eq("razorpay_order_id", orderId)
        .maybeSingle();
      rethrow(error);
      return (data as PaymentRow | null) ?? null;
    },
    async findPaymentById(id) {
      const { data, error } = await client.from("payments").select("*").eq("id", id).maybeSingle();
      rethrow(error);
      return (data as PaymentRow | null) ?? null;
    },
    async insertPayment(row: PaymentInsert) {
      const { data, error } = await client
        .from("payments")
        .insert(row)
        .select("*")
        .maybeSingle();
      rethrow(error);
      if (!data) throw new Error("payment insert returned no row");
      return data as PaymentRow;
    },
    async updatePayment(id, patch) {
      const { error } = await client
        .from("payments")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);
      rethrow(error);
    },
    async getEntitlement(userId) {
      const { data, error } = await client
        .from("plan_entitlements")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      rethrow(error);
      return (data as EntitlementRow | null) ?? null;
    },
    async upsertSubscription(row: SubscriptionInsert) {
      // Keyed by razorpay_subscription_id when we have one (Razorpay
      // Subscriptions API), otherwise fall back to a fresh row per
      // captured one-time payment (each renewal is its own purchase).
      const { data, error } = row.razorpay_subscription_id
        ? await client
            .from("subscriptions")
            .upsert(row, { onConflict: "razorpay_subscription_id" })
            .select("*")
            .maybeSingle()
        : await client.from("subscriptions").insert(row).select("*").maybeSingle();
      rethrow(error);
      if (!data) throw new Error("subscription write returned no row");
      return data as SubscriptionRow;
    },
    async findSubscriptionByRazorpayId(id) {
      const { data, error } = await client
        .from("subscriptions")
        .select("*")
        .eq("razorpay_subscription_id", id)
        .maybeSingle();
      rethrow(error);
      return (data as SubscriptionRow | null) ?? null;
    },
    async upsertEntitlement(row: EntitlementInsert) {
      const { error } = await client
        .from("plan_entitlements")
        .upsert(row, { onConflict: "user_id" });
      rethrow(error);
    },
    async countUsageSince(userId, sinceIso) {
      const { count, error } = await client
        .from("usage_records")
        .select("*", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("recorded_at", sinceIso);
      rethrow(error);
      return count ?? 0;
    },
    async insertUsage(userId, toolType) {
      const { error } = await client
        .from("usage_records")
        .insert({ user_id: userId, tool_type: toolType.slice(0, 64) });
      rethrow(error);
    },
  };
}
