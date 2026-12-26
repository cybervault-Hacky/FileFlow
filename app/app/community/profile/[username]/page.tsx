import type { Metadata } from "next";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getProfileByUsername } from "@/lib/community/server";
import ProfileView from "@/components/community/ProfileView";

/**
 * Generate SEO and Open Graph metadata for public creator profiles.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      title: `@${username} — FileFlow Creator Portfolio`,
      description: `View @${username}’s public workflows and resources on FileFlow.`,
    };
  }

  const profile = await getProfileByUsername(admin, username.toLowerCase());
  if (!profile || !profile.username) {
    return {
      title: "Creator Not Found — FileFlow",
      description: "That creator profile does not exist.",
    };
  }

  const isPrivate = profile.is_profile_public === false;
  if (isPrivate) {
    return {
      title: `@${profile.username} — FileFlow Creator Portfolio`,
      description: "This creator profile is private.",
      robots: {
        index: false,
        follow: false,
        nocache: true,
        googleBot: {
          index: false,
          follow: false,
        },
      },
      openGraph: {
        title: `@${profile.username} — FileFlow`,
        description: "This creator profile is private.",
        url: `/app/community/profile/${profile.username}`,
        siteName: "FileFlow",
        images: [],
      },
      twitter: {
        card: "summary",
        title: `@${profile.username} — FileFlow`,
        description: "This creator profile is private.",
      },
    };
  }

  const name = profile.display_name?.trim() || profile.username;
  const bio = profile.bio?.trim() || `Explore public workflows, tools, and community resources by ${name} on FileFlow.`;

  return {
    title: `${name} (@${profile.username}) — FileFlow Creator Portfolio`,
    description: bio.slice(0, 160),
    openGraph: {
      title: `${name} (@${profile.username}) — FileFlow`,
      description: bio.slice(0, 160),
      url: `/app/community/profile/${profile.username}`,
      siteName: "FileFlow",
      images: profile.cover_url ? [profile.cover_url] : profile.avatar_url ? [profile.avatar_url] : [],
    },
    twitter: {
      card: "summary_large_image",
      title: `${name} (@${profile.username}) — FileFlow`,
      description: bio.slice(0, 160),
    },
  };
}

/** Public creator profile view. */
export default async function CommunityProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  return <ProfileView username={username} />;
}
