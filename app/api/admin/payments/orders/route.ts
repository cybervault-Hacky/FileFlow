import { NextResponse } from "next/server";
import { requireControlCenterDeveloper } from "@/lib/admin/server";
import { getQrPaymentStore } from "@/lib/payments/qr/server";
import type { QrPaymentStatus } from "@/lib/payments/qr/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || undefined) as QrPaymentStatus | undefined;
  const search = url.searchParams.get("search") || undefined;
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "25", 10)));
  const offset = (page - 1) * limit;

  const store = getQrPaymentStore();
  const { orders, total } = await store.listOrders({ status, search, limit, offset });

  return NextResponse.json({
    ok: true,
    orders,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
}
