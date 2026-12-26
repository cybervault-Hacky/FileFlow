/**
 * Server-only helper to get an initialized QrPaymentService.
 */

import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { SupabaseQrPaymentStore, MemoryQrPaymentStore, type QrPaymentStore } from "./store";
import { QrPaymentService } from "./service";

let sharedMemoryStore: MemoryQrPaymentStore | null = null;

export function getQrPaymentStore(): QrPaymentStore {
  const admin = getSupabaseAdminClient();
  if (admin) {
    return new SupabaseQrPaymentStore(admin);
  }
  if (!sharedMemoryStore) {
    sharedMemoryStore = new MemoryQrPaymentStore();
  }
  return sharedMemoryStore;
}

export function getQrPaymentService(): QrPaymentService {
  return new QrPaymentService(getQrPaymentStore());
}
