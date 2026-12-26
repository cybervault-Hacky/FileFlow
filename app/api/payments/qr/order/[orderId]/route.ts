import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getQrPaymentService } from "@/lib/payments/qr/server";
import { isDeveloperUser } from "@/lib/membership/resolve";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  props: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await props.params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: "Unavailable" }, { status: 503 });
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const admin = getSupabaseAdminClient();
  const isDev = admin ? await isDeveloperUser(admin, user.id, user.email) : false;

  const service = getQrPaymentService();
  const result = await service.getOrderStatus(orderId, user.id, isDev);

  if (!result.ok || !result.order) {
    return NextResponse.json(
      { ok: false, error: result.error || "Order not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    order: result.order,
  });
}
