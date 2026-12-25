/**
 * Server-side referral attribution + reward completion.
 * - Codes are resolved against profiles.referral_code server-side; the
 *   client can never invent a referrer or a credit amount.
 * - A reward completes only when the invited user has a verified email
 *   AND at least one successful (settled) credit operation — or a
 *   completed legacy usage record — and is granted exactly once via the
 *   ff_grant_referral_reward RPC (unique ledger operation_key).
 * - Self-referrals and repeat attributions are rejected/idempotent.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createCreditStore } from "./store";

export interface ReferralRow {
  id: string;
  referrer_id: string;
  invited_id: string;
  referral_code: string;
  status: "pending_verification" | "waiting_first_operation" | "completed" | "rejected";
  reward_credits: number;
  created_at: string;
  completed_at: string | null;
}

async function emailConfirmed(admin: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data } = await admin.auth.admin.getUserById(userId);
    return Boolean(data.user?.email_confirmed_at);
  } catch {
    return false;
  }
}

async function hasSuccessfulOperation(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { count: ledgerCount } = await admin
    .from("credit_ledger")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("reason", "consume");
  if ((ledgerCount ?? 0) > 0) return true;
  const { count: usageCount } = await admin
    .from("usage_records")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);
  return (usageCount ?? 0) > 0;
}

/** Grant the reward if the invited user is verified + has operated. */
export async function maybeCompleteReferral(
  admin: SupabaseClient,
  invitedUserId: string
): Promise<boolean> {
  const { data: ref } = await admin
    .from("referrals")
    .select("*")
    .eq("invited_id", invitedUserId)
    .maybeSingle();
  if (!ref) return false;
  const referral = ref as ReferralRow;
  if (referral.status === "completed" || referral.status === "rejected") return false;

  const verified = await emailConfirmed(admin, invitedUserId);
  if (!verified) {
    if (referral.status !== "pending_verification") {
      await admin.from("referrals").update({ status: "pending_verification" }).eq("id", referral.id);
    }
    return false;
  }
  if (!(await hasSuccessfulOperation(admin, invitedUserId))) {
    if (referral.status !== "waiting_first_operation") {
      await admin.from("referrals").update({ status: "waiting_first_operation" }).eq("id", referral.id);
    }
    return false;
  }
  const store = createCreditStore(admin);
  const out = await store.grantReferralReward(referral.id);
  return out.granted || out.duplicate === true;
}

/**
 * Attribute the current user to a referrer by code. Idempotent: the
 * invited_id unique constraint means the first valid attribution wins.
 * Returns the referral row (existing or created) or a rejection reason.
 */
export async function attributeReferral(
  admin: SupabaseClient,
  invitedUserId: string,
  rawCode: string | null | undefined
): Promise<{ ok: boolean; reason?: string; referral?: ReferralRow }> {
  const code = (rawCode ?? "").trim().toUpperCase();
  if (!code) return { ok: false, reason: "missing_code" };

  const { data: existing } = await admin
    .from("referrals")
    .select("*")
    .eq("invited_id", invitedUserId)
    .maybeSingle();
  if (existing) {
    await maybeCompleteReferral(admin, invitedUserId);
    return { ok: true, referral: existing as ReferralRow };
  }

  const { data: referrer } = await admin
    .from("profiles")
    .select("id")
    .eq("referral_code", code)
    .maybeSingle();
  if (!referrer) return { ok: false, reason: "invalid_code" };
  const referrerId = (referrer as { id: string }).id;
  if (referrerId === invitedUserId) return { ok: false, reason: "self_referral" };

  const verified = await emailConfirmed(admin, invitedUserId);
  const { data: inserted, error } = await admin
    .from("referrals")
    .insert({
      referrer_id: referrerId,
      invited_id: invitedUserId,
      referral_code: code,
      status: verified ? "waiting_first_operation" : "pending_verification",
      reward_credits: 40,
    })
    .select("*")
    .maybeSingle();
  if (error || !inserted) {
    // Race: another attribution landed first — treat as idempotent success
    // only if a row for this invited user now exists.
    const { data: raced } = await admin
      .from("referrals")
      .select("*")
      .eq("invited_id", invitedUserId)
      .maybeSingle();
    if (raced) return { ok: true, referral: raced as ReferralRow };
    return { ok: false, reason: "insert_failed" };
  }

  await maybeCompleteReferral(admin, invitedUserId);
  const { data: final } = await admin
    .from("referrals")
    .select("*")
    .eq("id", (inserted as ReferralRow).id)
    .maybeSingle();
  return { ok: true, referral: (final as ReferralRow) ?? (inserted as ReferralRow) };
}
