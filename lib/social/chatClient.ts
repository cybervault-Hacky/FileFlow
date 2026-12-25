/** Browser chat/sharing client. Fail-soft helpers; realtime subscription
 *  with polling fallback keeps messages flowing when realtime is off. */
import type { SocialProfile } from "./client";

export interface ChatAttachment {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  /** Effective status: active | revoked | expired | limit_reached. */
  status: string;
  expires_at?: string | null;
  download_count?: number | null;
  max_downloads?: number | null;
  password_protected?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  body: string | null;
  createdAt: string;
  readAt: string | null;
  attachment: ChatAttachment | null;
}

export interface ThreadData {
  conversationId: string | null;
  peer: SocialProfile | null;
  messages: ChatMessage[];
}

export interface ConversationSummary {
  peer: SocialProfile | null;
  conversationId: string | null;
  unread: number;
  lastMessage: { preview: string; at: string } | null;
}

async function req<T>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(path, { credentials: "same-origin", ...init });
    const data = (await res.json().catch(() => null)) as T | null;
    return res.ok ? data : null;
  } catch {
    return null;
  }
}

function post(body: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export async function fetchThread(peerId: string): Promise<ThreadData | null> {
  return req<ThreadData>(`/api/messages/${peerId}`);
}

export async function fetchConversations(): Promise<ConversationSummary[]> {
  const data = await req<{ conversations: ConversationSummary[] }>("/api/chat/conversations");
  return data?.conversations ?? [];
}

export async function sendMessage(recipientId: string, body: string, shareId?: string): Promise<boolean> {
  return (await req("/api/messages", post({ recipientId, body, shareId }))) !== null;
}

export async function markThreadRead(peerId: string): Promise<void> {
  await req("/api/messages/read", post({ userId: peerId }));
}

export interface ShareSummary {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  createdAt: string;
  expiresAt: string | null;
  downloadCount: number;
  maxDownloads: number | null;
  lastDownloadedAt: string | null;
  passwordProtected: boolean;
  other: SocialProfile | null;
}

export interface ShareUploadOptions {
  expiresInHours?: number;
  /** Blank/null = unlimited downloads. */
  maxDownloads?: number | null;
  password?: string;
}

export async function uploadShare(
  file: File,
  recipientId: string,
  options: ShareUploadOptions = {}
): Promise<{ share: { id: string } } | null> {
  try {
    const form = new FormData();
    form.set("file", file);
    form.set("recipientId", recipientId);
    if (options.expiresInHours) form.set("expiresInHours", String(options.expiresInHours));
    if (options.maxDownloads) form.set("maxDownloads", String(options.maxDownloads));
    if (options.password) form.set("password", options.password);
    const res = await fetch("/api/shares/upload", { method: "POST", body: form, credentials: "same-origin" });
    const data = (await res.json().catch(() => null)) as { share: { id: string } } | null;
    return res.ok ? data : null;
  } catch {
    return null;
  }
}

export async function fetchShareDownloadUrl(shareId: string): Promise<string | null> {
  const data = await req<{ url: string }>(`/api/shares/${shareId}/download`);
  return data?.url ?? null;
}

export type ShareDownloadResult =
  | { ok: true; url: string }
  | { ok: false; code: string; message: string };

/**
 * Password-aware download request. The server enforces expiry and the
 * recipient download limit atomically; error codes map to honest UI
 * copy (password_required / invalid_password / expired / revoked /
 * download_limit_reached / not_found).
 */
export async function requestShareDownload(
  shareId: string,
  password?: string
): Promise<ShareDownloadResult> {
  try {
    const res = await fetch(`/api/shares/${shareId}/download`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(password ? { password } : {}),
    });
    const data = (await res.json().catch(() => null)) as
      | { url?: string; code?: string; message?: string }
      | null;
    if (res.ok && data?.url) return { ok: true, url: data.url };
    const code = data?.code ?? "download_failed";
    const messages: Record<string, string> = {
      password_required: "This share is password-protected — enter the password the sender gave you.",
      invalid_password: "That password doesn’t match this share.",
      password_locked: "Too many incorrect password attempts — this share’s password is temporarily locked. Try again in a few minutes.",
      not_ready: "This share isn’t ready to download yet.",
      expired: "This share has expired.",
      revoked: "This share was revoked by the sender.",
      download_limit_reached: "This share’s download limit has been reached.",
      not_found: "That share wasn’t found.",
      unauthorized: "Sign in again to download this share.",
    };
    return {
      ok: false,
      code,
      message: data?.message ?? messages[code] ?? "Download failed — please retry.",
    };
  } catch {
    return { ok: false, code: "network_error", message: "Download failed — check your connection and retry." };
  }
}

export async function revokeShare(shareId: string): Promise<boolean> {
  return (await req(`/api/shares/${shareId}/revoke`, post({}))) !== null;
}

export async function fetchShares(): Promise<{ sent: ShareSummary[]; received: ShareSummary[] } | null> {
  return req("/api/shares");
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

export type { SocialProfile };
