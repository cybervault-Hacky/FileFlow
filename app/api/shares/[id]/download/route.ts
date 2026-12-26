import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySharePassword } from "@/lib/social/share-security";
import {
  nextPasswordFailureState, passwordLockActive, passwordRetryAfterMinutes,
} from "@/lib/social/share-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ShareRow {
  sender_id: string;
  recipient_id: string;
  storage_path: string;
  status: string;
  mime_type: string;
  filename: string;
  expires_at: string | null;
  max_downloads: number | null;
  download_count: number | null;
  password_hash: string | null;
  password_salt: string | null;
  password_failed_attempts: number | null;
  password_locked_until: string | null;
}

const REASON_MESSAGES: Record<string, string> = {
  revoked: "This share was revoked by the sender.",
  expired: "This share has expired.",
  download_limit_reached: "This share’s download limit has been reached.",
  not_found: "That share wasn’t found.",
  not_ready: "This share isn’t ready to download yet.",
};

/**
 * Issue a short-lived (60s) signed URL for a share — but only after the
 * full gate: authenticated participant → not revoked/expired → password
 * (recipient only; the sender who set it is not re-prompted) → atomic
 * download-limit consumption via ff_consume_file_share_download.
 * GET works for unprotected shares (back-compat); POST carries the
 * optional password. The bucket stays private — no public URLs exist.
 */
async function issueDownload(request: Request, id: string, isPost: boolean) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });

  let suppliedPassword: string | null = null;
  if (isPost) {
    const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
    suppliedPassword = typeof body?.password === "string" ? body.password : null;
  }

  const { data: share, error } = await admin
    .from("file_shares")
    .select(
      "sender_id, recipient_id, storage_path, status, mime_type, filename, expires_at, max_downloads, download_count, password_hash, password_salt, password_failed_attempts, password_locked_until"
    )
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ code: "share_lookup_failed" }, { status: 500 });
  const s = share as ShareRow | null;
  if (!s || (s.sender_id !== user.id && s.recipient_id !== user.id)) {
    return NextResponse.json({ code: "not_found" }, { status: 404 });
  }

  const passwordProtected = Boolean(s.password_hash && s.password_salt);
  const meta = {
    passwordProtected,
    expiresAt: s.expires_at,
    downloadCount: Number(s.download_count ?? 0),
    maxDownloads: s.max_downloads,
    filename: s.filename,
  };

  if (passwordProtected && s.sender_id !== user.id) {
    if (!suppliedPassword) {
      return NextResponse.json({ code: "password_required", ...meta }, { status: 401 });
    }
    if (passwordLockActive(s.password_locked_until)) {
      return NextResponse.json(
        {
          code: "password_locked",
          message: "Too many incorrect password attempts — this share’s password is temporarily locked. Please try again in a few minutes.",
          retryAfterMinutes: passwordRetryAfterMinutes(s.password_locked_until),
          ...meta,
        },
        { status: 429 }
      );
    }
    const ok = await verifySharePassword(
      suppliedPassword,
      s.password_salt as string,
      s.password_hash as string
    );
    if (!ok) {
      const next = nextPasswordFailureState(s.password_failed_attempts);
      try {
        await admin
          .from("file_shares")
          .update({
            password_failed_attempts: next.failedAttempts,
            password_locked_until: next.lockedUntil,
          })
          .eq("id", id);
      } catch {
        // Throttle bookkeeping is best-effort; the rejection still stands.
      }
      if (next.lockedUntil) {
        return NextResponse.json(
          {
            code: "password_locked",
            message: "Too many incorrect password attempts — this share’s password is now locked for 15 minutes.",
            retryAfterMinutes: passwordRetryAfterMinutes(next.lockedUntil),
            ...meta,
          },
          { status: 429 }
        );
      }
      return NextResponse.json({ code: "invalid_password", message: "That password doesn’t match this share.", ...meta }, { status: 403 });
    }
    if ((s.password_failed_attempts ?? 0) > 0 || s.password_locked_until) {
      try {
        await admin
          .from("file_shares")
          .update({ password_failed_attempts: 0, password_locked_until: null })
          .eq("id", id);
      } catch {
        // Best-effort reset only.
      }
    }
  }

  const { data: consumed, error: rpcError } = await admin.rpc(
    "ff_consume_file_share_download",
    { p_share_id: id, p_actor: user.id }
  );
  if (rpcError) return NextResponse.json({ code: "share_gate_failed" }, { status: 500 });
  const gate = consumed as {
    allowed: boolean;
    reason: string;
    download_count?: number;
    max_downloads?: number | null;
  } | null;
  if (!gate?.allowed) {
    const reason = gate?.reason ?? "not_found";
    const status = reason === "not_found" ? 404 : reason === "revoked" || reason === "expired" ? 410 : 403;

    // Track visitor analytics for expired attempts or download-limit reached events (exclude sender)
    if (user.id !== s.sender_id) {
      if (reason === "expired") {
        void admin.from("share_analytics_events").insert({ share_id: id, event_type: "expired_attempt", actor_id: user.id });
      } else if (reason === "download_limit_reached") {
        void admin.from("share_analytics_events").insert({ share_id: id, event_type: "limit_reached", actor_id: user.id });
      }
    }

    return NextResponse.json(
      {
        code: reason === "download_limit_reached" ? "download_limit_reached" : reason,
        message: REASON_MESSAGES[reason] ?? "This share is no longer available.",
        ...meta,
        downloadCount: gate?.download_count ?? meta.downloadCount,
        maxDownloads: gate?.max_downloads ?? meta.maxDownloads,
      },
      { status }
    );
  }

  const { data, error: signError } = await admin.storage
    .from("shared-files")
    .createSignedUrl(s.storage_path, 60);
  if (signError || !data) return NextResponse.json({ code: "sign_failed" }, { status: 500 });

  // Record visitor download access event (exclude sender's own downloads from analytics)
  if (user.id !== s.sender_id) {
    void admin.from("share_analytics_events").insert({ share_id: id, event_type: "download", actor_id: user.id });
  }

  return NextResponse.json({
    url: data.signedUrl,
    expiresInSeconds: 60,
    downloadCount: gate.download_count ?? meta.downloadCount,
    maxDownloads: gate.max_downloads ?? meta.maxDownloads,
    expiresAt: s.expires_at,
    passwordProtected,
  });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return issueDownload(request, id, false);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return issueDownload(request, id, true);
}
