"use client";
import { ChatThread } from "@/components/chat/ChatClient";

export default function ChatThreadPage({
  peerId,
  initialSharePrompt,
}: {
  peerId: string;
  initialSharePrompt?: boolean;
}) {
  return <ChatThread peerId={peerId} initialSharePrompt={initialSharePrompt} />;
}
