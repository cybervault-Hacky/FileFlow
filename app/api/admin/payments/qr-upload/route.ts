import { NextResponse } from "next/server";
import { requireControlCenterDeveloper } from "@/lib/admin/server";
import { getQrPaymentStore } from "@/lib/payments/qr/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json({ ok: false, error: "Please select an image file to upload." }, { status: 400 });
    }

    const blob = file as Blob;
    if (!ALLOWED_MIME_TYPES.has(blob.type)) {
      return NextResponse.json(
        { ok: false, error: "Invalid image format. Supported formats: PNG, JPEG, WebP." },
        { status: 400 }
      );
    }

    if (blob.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Image file is too large (maximum 5 MB)." },
        { status: 400 }
      );
    }

    const arrayBuffer = await blob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    // Persist to static public directory for universal reliable serving
    try {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const dir = path.join(process.cwd(), "public", "payments");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "payment-qr.jpg"), buffer);
    } catch {
      /* non-fatal */
    }

    const store = getQrPaymentStore();
    const updated = await store.updateConfig({ qrImageUrl: "/payments/payment-qr.jpg" }, ctx.userId);

    await store.recordAuditLog({
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "payment_qr_config_update",
      details: { action: "qr_image_uploaded", mime: blob.type, size: blob.size },
    });

    return NextResponse.json({
      ok: true,
      qrImageUrl: updated.qrImageUrl,
      message: "Payment QR code updated successfully.",
    });
  } catch (err) {
    console.error("[admin/payments/qr-upload] Error:", err);
    return NextResponse.json({ ok: false, error: "Failed to process image upload." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const ctx = await requireControlCenterDeveloper();
  if (!ctx.ok) return ctx.response;

  try {
    try {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const filePath = path.join(process.cwd(), "public", "payments", "payment-qr.jpg");
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      /* non-fatal */
    }

    const store = getQrPaymentStore();
    const updated = await store.updateConfig({ qrImageUrl: null }, ctx.userId);

    await store.recordAuditLog({
      actorId: ctx.userId,
      actorEmail: ctx.email,
      action: "payment_qr_config_update",
      details: { action: "qr_image_removed" },
    });

    return NextResponse.json({
      ok: true,
      qrImageUrl: null,
      message: "Payment QR code removed successfully.",
    });
  } catch (err) {
    console.error("[admin/payments/qr-upload] DELETE Error:", err);
    return NextResponse.json({ ok: false, error: "Failed to remove QR code." }, { status: 500 });
  }
}
