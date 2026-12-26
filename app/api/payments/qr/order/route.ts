import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getQrPaymentService } from "@/lib/payments/qr/server";
import { validatePlanId } from "@/lib/payments/qr/validation";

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
      { ok: false, error: "Please sign in to upgrade." },
      { status: 401 }
    );
  }

  const body = (await request.json().catch(() => null)) as { plan?: unknown } | null;
  const plan = typeof body?.plan === "string" ? body.plan : "pro_monthly";

  if (!validatePlanId(plan)) {
    return NextResponse.json(
      { ok: false, error: "Invalid membership plan selected." },
      { status: 400 }
    );
  }

  const service = getQrPaymentService();
  const result = await service.createOrder({
    userId: user.id,
    userEmail: user.email,
    plan,
  });

  if (!result.ok || !result.order) {
    return NextResponse.json(
      { ok: false, error: result.error || "Unable to initiate payment." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    order: result.order,
  });
}
