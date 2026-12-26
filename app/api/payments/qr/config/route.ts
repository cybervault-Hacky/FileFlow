import { NextResponse } from "next/server";
import { getQrPaymentStore } from "@/lib/payments/qr/server";
import { resolvePublicQrConfig } from "@/lib/payments/qr/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const store = getQrPaymentStore();
  const rawConfig = await store.getConfig();
  const publicConfig = resolvePublicQrConfig(rawConfig);
  return NextResponse.json(publicConfig);
}
