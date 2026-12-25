import ProfileView from "@/components/community/ProfileView";

/** Public creator profile. */
export default async function CommunityProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return <ProfileView username={username} />;
}
