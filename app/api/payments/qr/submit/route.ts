import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getQrPaymentService } from "@/lib/payments/qr/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Authentication system is unavailable." },
      { status: 503 }
    );
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Please sign in to submit payment details." },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    orderId?: unknown;
    transactionReference?: unknown;
  } | null;

  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  const transactionReference =
    typeof body?.transactionReference === "string" ? body.transactionReference.trim() : "";

  if (!orderId) {
    return NextResponse.json(
      { ok: false, error: "Order ID is required." },
      { status: 400 }
    );
  }

  if (!transactionReference) {
    return NextResponse.json(
      { ok: false, error: "Please enter the transaction reference / UTR." },
      { status: 400 }
    );
  }

  const service = getQrPaymentService();
  const outcome = await service.submitPayment({
    orderId,
    userId: user.id,
    transactionReference,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, status: outcome.status, error: outcome.message },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: outcome.status,
    message: outcome.message,
    order: outcome.order,
  });
}
