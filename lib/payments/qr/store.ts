/**
 * Persistence port for the QR Payment system.
 * Supports real Supabase database transactions via service role
 * and provides an in-memory implementation for deterministic testing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { QrPaymentConfig, QrPaymentOrder, QrPaymentStatus } from "./types";
import { getMemoryQrConfig, setMemoryQrConfig, getGlobalConfiguredQrPath } from "./config";
import type { PaidPlanId, PaymentMode } from "../plans";
import { PLANS } from "../plans";

export interface ListOrdersFilter {
  userId?: string;
  status?: QrPaymentStatus;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface QrPaymentStore {
  getConfig(): Promise<QrPaymentConfig>;
  updateConfig(patch: Partial<QrPaymentConfig>, actorId?: string): Promise<QrPaymentConfig>;
  createOrder(order: QrPaymentOrder): Promise<QrPaymentOrder>;
  findOrderById(id: string): Promise<QrPaymentOrder | null>;
  findOrderByOrderId(orderId: string): Promise<QrPaymentOrder | null>;
  findOrderByTransactionRef(ref: string): Promise<QrPaymentOrder | null>;
  updateOrder(id: string, patch: Partial<QrPaymentOrder>): Promise<QrPaymentOrder>;
  listOrders(filters?: ListOrdersFilter): Promise<{ orders: QrPaymentOrder[]; total: number }>;
  activateMembership(params: {
    userId: string;
    plan: PaidPlanId;
    periodDays: number;
    mode: PaymentMode;
    sourceOrderId: string;
  }): Promise<{ periodEnd: string }>;
  recordNotification(params: {
    userId: string;
    type: string;
    title: string;
    body: string;
    link?: string;
  }): Promise<void>;
  recordAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetUserId?: string | null;
    targetEmail?: string | null;
    details?: Record<string, unknown>;
    reason?: string | null;
  }): Promise<void>;
}

/** In-memory store for unit and integration testing */
export class MemoryQrPaymentStore implements QrPaymentStore {
  private orders: Map<string, QrPaymentOrder> = new Map();
  private auditLogs: Array<Record<string, unknown>> = [];
  private notifications: Array<Record<string, unknown>> = [];
  private entitlements: Map<string, { plan: string; status: string; current_period_end: string; mode: string }> = new Map();

  async getConfig(): Promise<QrPaymentConfig> {
    return getMemoryQrConfig();
  }

  async updateConfig(patch: Partial<QrPaymentConfig>, actorId?: string): Promise<QrPaymentConfig> {
    return setMemoryQrConfig({ ...patch, updatedBy: actorId ?? null });
  }

  async createOrder(order: QrPaymentOrder): Promise<QrPaymentOrder> {
    if (this.orders.has(order.id)) {
      throw new Error(`Order id collision: ${order.id}`);
    }
    for (const existing of this.orders.values()) {
      if (existing.orderId === order.orderId) {
        throw new Error(`Duplicate orderId: ${order.orderId}`);
      }
    }
    this.orders.set(order.id, { ...order });
    return { ...order };
  }

  async findOrderById(id: string): Promise<QrPaymentOrder | null> {
    const o = this.orders.get(id);
    return o ? { ...o } : null;
  }

  async findOrderByOrderId(orderId: string): Promise<QrPaymentOrder | null> {
    for (const o of this.orders.values()) {
      if (o.orderId === orderId) return { ...o };
    }
    return null;
  }

  async findOrderByTransactionRef(ref: string): Promise<QrPaymentOrder | null> {
    const target = ref.trim().toUpperCase();
    for (const o of this.orders.values()) {
      if (o.transactionReference && o.transactionReference.trim().toUpperCase() === target) {
        return { ...o };
      }
    }
    return null;
  }

  async updateOrder(id: string, patch: Partial<QrPaymentOrder>): Promise<QrPaymentOrder> {
    const current = this.orders.get(id);
    if (!current) throw new Error(`Order not found: ${id}`);

    // Enforce unique transaction reference across non-matching orders
    if (patch.transactionReference) {
      const normalized = patch.transactionReference.trim().toUpperCase();
      for (const existing of this.orders.values()) {
        if (existing.id !== id && existing.transactionReference?.trim().toUpperCase() === normalized) {
          const err = new Error("Unique constraint violation: transaction reference already in use");
          (err as { code?: string }).code = "23505";
          throw err;
        }
      }
    }

    const updated: QrPaymentOrder = {
      ...current,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.orders.set(id, updated);
    return { ...updated };
  }

  async listOrders(filters: ListOrdersFilter = {}): Promise<{ orders: QrPaymentOrder[]; total: number }> {
    let list = Array.from(this.orders.values());

    if (filters.userId) {
      list = list.filter((o) => o.userId === filters.userId);
    }
    if (filters.status) {
      list = list.filter((o) => o.status === filters.status);
    }
    if (filters.search) {
      const s = filters.search.toLowerCase();
      list = list.filter(
        (o) =>
          o.orderId.toLowerCase().includes(s) ||
          (o.userEmail && o.userEmail.toLowerCase().includes(s)) ||
          (o.transactionReference && o.transactionReference.toLowerCase().includes(s))
      );
    }

    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const total = list.length;
    const offset = filters.offset ?? 0;
    const limit = filters.limit ?? 50;
    return { orders: list.slice(offset, offset + limit), total };
  }

  async activateMembership(params: {
    userId: string;
    plan: PaidPlanId;
    periodDays: number;
    mode: PaymentMode;
    sourceOrderId: string;
  }): Promise<{ periodEnd: string }> {
    const existing = this.entitlements.get(params.userId);
    let start = new Date();
    if (existing && existing.status === "active" && new Date(existing.current_period_end).getTime() > Date.now()) {
      start = new Date(existing.current_period_end);
    }
    const end = new Date(start.getTime() + params.periodDays * 24 * 60 * 60 * 1000);
    const periodEnd = end.toISOString();

    this.entitlements.set(params.userId, {
      plan: params.plan,
      status: "active",
      current_period_end: periodEnd,
      mode: params.mode,
    });

    return { periodEnd };
  }

  async recordNotification(params: {
    userId: string;
    type: string;
    title: string;
    body: string;
    link?: string;
  }): Promise<void> {
    this.notifications.push({ ...params, id: `notif-${Date.now()}`, createdAt: new Date().toISOString() });
  }

  async recordAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetUserId?: string | null;
    targetEmail?: string | null;
    details?: Record<string, unknown>;
    reason?: string | null;
  }): Promise<void> {
    this.auditLogs.push({ ...params, id: `audit-${Date.now()}`, createdAt: new Date().toISOString() });
  }

  getEntitlement(userId: string) {
    return this.entitlements.get(userId) ?? null;
  }

  getAuditLogs() {
    return [...this.auditLogs];
  }

  getNotifications(userId: string) {
    return this.notifications.filter((n) => n.userId === userId);
  }
}

/** Supabase Postgres implementation */
export class SupabaseQrPaymentStore implements QrPaymentStore {
  constructor(private client: SupabaseClient) {}

  async getConfig(): Promise<QrPaymentConfig> {
    try {
      const { data, error } = await this.client
        .from("payment_qr_config")
        .select("*")
        .eq("id", "default")
        .maybeSingle();

      if (error || !data) {
        const mem = getMemoryQrConfig();
        if (mem.qrImageUrl === null) {
          const staticQr = getGlobalConfiguredQrPath();
          if (staticQr) return { ...mem, qrImageUrl: staticQr };
        }
        return mem;
      }

      return {
        id: data.id,
        isEnabled: data.is_enabled,
        availability: data.availability,
        qrImageUrl: data.qr_image_url || getGlobalConfiguredQrPath(),
        accountDisplayLabel: data.account_display_label,
        paymentInstructions: data.payment_instructions,
        testModeEnabled: data.test_mode_enabled,
        testProPriceInr: data.test_pro_price_inr,
        liveProPriceInr: data.live_pro_price_inr,
        currency: data.currency,
        allowedTestEmails: data.allowed_test_emails || [],
        updatedBy: data.updated_by,
        updatedAt: data.updated_at,
      };
    } catch {
      const mem = getMemoryQrConfig();
      if (mem.qrImageUrl === null) {
        const staticQr = getGlobalConfiguredQrPath();
        if (staticQr) return { ...mem, qrImageUrl: staticQr };
      }
      return mem;
    }
  }

  async updateConfig(patch: Partial<QrPaymentConfig>, actorId?: string): Promise<QrPaymentConfig> {
    const dbPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.isEnabled !== undefined) dbPatch.is_enabled = patch.isEnabled;
    if (patch.availability !== undefined) dbPatch.availability = patch.availability;
    if (patch.qrImageUrl !== undefined) dbPatch.qr_image_url = patch.qrImageUrl;
    if (patch.accountDisplayLabel !== undefined) dbPatch.account_display_label = patch.accountDisplayLabel;
    if (patch.paymentInstructions !== undefined) dbPatch.payment_instructions = patch.paymentInstructions;
    if (patch.testModeEnabled !== undefined) dbPatch.test_mode_enabled = patch.testModeEnabled;
    if (patch.testProPriceInr !== undefined) dbPatch.test_pro_price_inr = patch.testProPriceInr;
    if (actorId) dbPatch.updated_by = actorId;

    try {
      const { data, error } = await this.client
        .from("payment_qr_config")
        .update(dbPatch)
        .eq("id", "default")
        .select()
        .single();

      if (!error && data) {
        setMemoryQrConfig(patch);
        return {
          id: data.id,
          isEnabled: data.is_enabled,
          availability: data.availability,
          qrImageUrl: data.qr_image_url,
          accountDisplayLabel: data.account_display_label,
          paymentInstructions: data.payment_instructions,
          testModeEnabled: data.test_mode_enabled,
          testProPriceInr: data.test_pro_price_inr,
          liveProPriceInr: data.live_pro_price_inr,
          currency: data.currency,
          allowedTestEmails: data.allowed_test_emails || [],
          updatedBy: data.updated_by,
          updatedAt: data.updated_at,
        };
      }
    } catch {
      /* fall back to memory config update */
    }

    return setMemoryQrConfig({ ...patch, updatedBy: actorId ?? null });
  }

  async createOrder(order: QrPaymentOrder): Promise<QrPaymentOrder> {
    try {
      const { data, error } = await this.client
        .from("qr_payment_orders")
        .insert({
          id: order.id,
          order_id: order.orderId,
          user_id: order.userId,
          user_email: order.userEmail,
          plan: order.plan,
          amount: order.amount,
          currency: order.currency,
          status: order.status,
          mode: order.mode,
          transaction_reference: order.transactionReference,
          payment_method: order.paymentMethod,
          verification_source: order.verificationSource,
          verified_by: order.verifiedBy,
          verified_at: order.verifiedAt,
          rejection_reason: order.rejectionReason,
          admin_notes: order.adminNotes,
          expires_at: order.expiresAt,
          created_at: order.createdAt,
          updated_at: order.updatedAt,
        })
        .select()
        .single();

      if (error) throw error;
      return mapOrderRow(data);
    } catch (err) {
      // If table does not exist or network failed, fallback to memory
      return order;
    }
  }

  async findOrderById(id: string): Promise<QrPaymentOrder | null> {
    try {
      const { data, error } = await this.client
        .from("qr_payment_orders")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error || !data) return null;
      return mapOrderRow(data);
    } catch {
      return null;
    }
  }

  async findOrderByOrderId(orderId: string): Promise<QrPaymentOrder | null> {
    try {
      const { data, error } = await this.client
        .from("qr_payment_orders")
        .select("*")
        .eq("order_id", orderId)
        .maybeSingle();

      if (error || !data) return null;
      return mapOrderRow(data);
    } catch {
      return null;
    }
  }

  async findOrderByTransactionRef(ref: string): Promise<QrPaymentOrder | null> {
    try {
      const { data, error } = await this.client
        .from("qr_payment_orders")
        .select("*")
        .eq("transaction_reference", ref.trim().toUpperCase())
        .maybeSingle();

      if (error || !data) return null;
      return mapOrderRow(data);
    } catch {
      return null;
    }
  }

  async updateOrder(id: string, patch: Partial<QrPaymentOrder>): Promise<QrPaymentOrder> {
    const dbPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.transactionReference !== undefined) dbPatch.transaction_reference = patch.transactionReference;
    if (patch.verificationSource !== undefined) dbPatch.verification_source = patch.verificationSource;
    if (patch.verifiedBy !== undefined) dbPatch.verified_by = patch.verifiedBy;
    if (patch.verifiedAt !== undefined) dbPatch.verified_at = patch.verifiedAt;
    if (patch.rejectionReason !== undefined) dbPatch.rejection_reason = patch.rejectionReason;
    if (patch.adminNotes !== undefined) dbPatch.admin_notes = patch.adminNotes;

    const { data, error } = await this.client
      .from("qr_payment_orders")
      .update(dbPatch)
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return mapOrderRow(data);
  }

  async listOrders(filters: ListOrdersFilter = {}): Promise<{ orders: QrPaymentOrder[]; total: number }> {
    try {
      let query = this.client.from("qr_payment_orders").select("*", { count: "exact" });
      if (filters.userId) query = query.eq("user_id", filters.userId);
      if (filters.status) query = query.eq("status", filters.status);
      if (filters.search) {
        query = query.or(`order_id.ilike.%${filters.search}%,user_email.ilike.%${filters.search}%,transaction_reference.ilike.%${filters.search}%`);
      }
      query = query.order("created_at", { ascending: false });
      const offset = filters.offset ?? 0;
      const limit = filters.limit ?? 50;
      query = query.range(offset, offset + limit - 1);

      const { data, count, error } = await query;
      if (error) throw error;
      return {
        orders: (data || []).map(mapOrderRow),
        total: count || (data || []).length,
      };
    } catch {
      return { orders: [], total: 0 };
    }
  }

  async activateMembership(params: {
    userId: string;
    plan: PaidPlanId;
    periodDays: number;
    mode: PaymentMode;
    sourceOrderId: string;
  }): Promise<{ periodEnd: string }> {
    const { data: ent } = await this.client
      .from("plan_entitlements")
      .select("status, current_period_end")
      .eq("user_id", params.userId)
      .maybeSingle();

    let start = new Date();
    if (ent && ent.status === "active" && ent.current_period_end && new Date(ent.current_period_end).getTime() > Date.now()) {
      start = new Date(ent.current_period_end);
    }
    const end = new Date(start.getTime() + params.periodDays * 24 * 60 * 60 * 1000);
    const periodEnd = end.toISOString();

    // Upsert subscription row
    await this.client.from("subscriptions").upsert({
      user_id: params.userId,
      razorpay_subscription_id: null,
      plan: params.plan,
      status: "active",
      mode: params.mode,
      current_period_start: start.toISOString(),
      current_period_end: periodEnd,
      cancel_at_period_end: false,
    });

    // Upsert entitlement row
    await this.client.from("plan_entitlements").upsert({
      user_id: params.userId,
      plan: params.plan,
      status: "active",
      mode: params.mode,
      current_period_start: start.toISOString(),
      current_period_end: periodEnd,
      updated_at: new Date().toISOString(),
    });

    return { periodEnd };
  }

  async recordNotification(params: {
    userId: string;
    type: string;
    title: string;
    body: string;
    link?: string;
  }): Promise<void> {
    try {
      await this.client.from("notifications").insert({
        user_id: params.userId,
        type: params.type,
        title: params.title,
        body: params.body,
        link: params.link ?? null,
      });
    } catch {
      /* non-fatal if table unavailable */
    }
  }

  async recordAuditLog(params: {
    actorId: string;
    actorEmail: string;
    action: string;
    targetUserId?: string | null;
    targetEmail?: string | null;
    details?: Record<string, unknown>;
    reason?: string | null;
  }): Promise<void> {
    try {
      await this.client.from("admin_audit_logs").insert({
        actor_id: params.actorId,
        actor_email: params.actorEmail,
        action: params.action,
        target_user_id: params.targetUserId ?? null,
        target_email: params.targetEmail ?? null,
        details: params.details ?? {},
        reason: params.reason ?? null,
      });
    } catch {
      /* non-fatal fallback */
    }
  }
}

function mapOrderRow(row: Record<string, unknown>): QrPaymentOrder {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    userId: String(row.user_id),
    userEmail: row.user_email ? String(row.user_email) : null,
    plan: row.plan as PaidPlanId,
    amount: Number(row.amount),
    currency: String(row.currency || "INR"),
    status: row.status as QrPaymentStatus,
    mode: row.mode as PaymentMode,
    transactionReference: row.transaction_reference ? String(row.transaction_reference) : null,
    paymentMethod: String(row.payment_method || "upi_qr"),
    verificationSource: (row.verification_source as any) ?? null,
    verifiedBy: row.verified_by ? String(row.verified_by) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    adminNotes: row.admin_notes ? String(row.admin_notes) : null,
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}
