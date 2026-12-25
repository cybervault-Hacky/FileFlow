/** Browser chat/sharing client. Fail-soft helpers; realtime subscription
 *  with polling fallback keeps messages flowing when realtime is off. */
import type { SocialProfile } from "./client";

export interface ChatAttachment {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  status: string;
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
  other: SocialProfile | null;
}

export async function uploadShare(file: File, recipientId: string): Promise<{ share: { id: string } } | null> {
  try {
    const form = new FormData();
    form.set("file", file);
    form.set("recipientId", recipientId);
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
