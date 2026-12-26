import { NextResponse } from "next/server";
import { requireControlCenterDeveloper } from "@/lib/admin/server";
import { getQrPaymentStore } from "@/lib/payments/qr/server";
import type { QrAvailability } from "@/lib/payments/qr/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const store = getQrPaymentStore();
  const config = await store.getConfig();
  return NextResponse.json({ ok: true, config });
}

export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as {
    isEnabled?: unknown;
    availability?: unknown;
    accountDisplayLabel?: unknown;
    paymentInstructions?: unknown;
    testModeEnabled?: unknown;
    testProPriceInr?: unknown;
    qrImageUrl?: unknown;
  } | null;

  const patch: Record<string, unknown> = {};

  if (typeof body?.isEnabled === "boolean") patch.isEnabled = body.isEnabled;
  if (
    typeof body?.availability === "string" &&
    ["active", "maintenance", "disabled"].includes(body.availability)
  ) {
    patch.availability = body.availability as QrAvailability;
  }
  if (typeof body?.accountDisplayLabel === "string" && body.accountDisplayLabel.trim()) {
    patch.accountDisplayLabel = body.accountDisplayLabel.trim().slice(0, 100);
  }
  if (typeof body?.paymentInstructions === "string" && body.paymentInstructions.trim()) {
    patch.paymentInstructions = body.paymentInstructions.trim().slice(0, 1000);
  }
  if (typeof body?.testModeEnabled === "boolean") {
    patch.testModeEnabled = body.testModeEnabled;
  }
  if (typeof body?.testProPriceInr === "number" && body.testProPriceInr > 0) {
    patch.testProPriceInr = Math.floor(body.testProPriceInr);
  }
  if (typeof body?.qrImageUrl === "string") {
    patch.qrImageUrl = body.qrImageUrl.trim() || null;
  }

  const store = getQrPaymentStore();
  const updated = await store.updateConfig(patch, ctx.userId);

  await store.recordAuditLog({
    actorId: ctx.userId,
    actorEmail: ctx.email,
    action: "payment_qr_config_update",
    details: { patch },
  });

  return NextResponse.json({ ok: true, config: updated });
}
