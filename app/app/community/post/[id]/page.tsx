import PostDetailView from "@/components/community/PostDetailView";

/** Single community post with assets and workflow import. */
export default async function CommunityPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PostDetailView id={id} />;
}
