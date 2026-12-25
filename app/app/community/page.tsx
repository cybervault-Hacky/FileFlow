import FeedView from "@/components/community/FeedView";

/** Community home — the chronological following feed. */
export default function CommunityPage() {
  return <FeedView mode="following" />;
}
