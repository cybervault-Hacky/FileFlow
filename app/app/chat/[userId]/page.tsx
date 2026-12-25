import ChatThreadPage from "./ChatThreadPage";

export const dynamic = "force-dynamic";

/** /app/chat/[userId] — 1:1 thread with a friend (?share=1 opens the
 *  stored-copy sharing note, linked from Friends). */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ share?: string }>;
}) {
  const { userId } = await params;
  const sp = await searchParams;
  return <ChatThreadPage peerId={userId} initialSharePrompt={sp.share === "1"} />;
}
