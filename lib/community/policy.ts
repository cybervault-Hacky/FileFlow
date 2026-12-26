/**
 * FileFlow Community policy: categories, post types, and validation for
 * everything a user can submit. Pure + client-safe — API routes re-run
 * the same validators server-side, and the database carries matching
 * CHECK constraints as a second line of defence.
 *
 * Community is completely free: nothing here depends on membership tier.
 */

export const COMMUNITY_CATEGORY_SUGGESTIONS = [
  "Design",
  "Photography",
  "Illustration",
  "Video & Motion",
  "Music & Audio",
  "Writing",
  "Development",
  "Productivity",
  "Documents",
  "Templates",
  "Workflows",
  "Other",
] as const;

export const POST_TYPES = [
  { value: "showcase", label: "Processing showcase" },
  { value: "workflow", label: "Workflow preset" },
  { value: "resource", label: "File resource" },
  { value: "tutorial", label: "Productivity tutorial" },
  { value: "tip", label: "File utility tip" },
  { value: "design", label: "Design / resource showcase" },
  { value: "update", label: "Creator update" },
] as const;
export type CommunityPostType = (typeof POST_TYPES)[number]["value"];
export const POST_TYPE_VALUES = POST_TYPES.map((t) => t.value) as string[];

export const POST_VISIBILITIES = ["public", "followers", "private"] as const;
export type PostVisibility = (typeof POST_VISIBILITIES)[number];

export const POST_LIMITS = {
  titleMax: 120,
  bodyMax: 4000,
  categoryMax: 60,
  externalUrlMax: 500,
  bioMax: 280,
  websiteMax: 300,
  collectionTitleMax: 80,
  collectionDescriptionMax: 300,
  reportReasonMax: 500,
  imageBytesMax: 10 * 1024 * 1024,
  fileBytesMax: 25 * 1024 * 1024,
  workflowStepsMax: 12,
} as const;

function cleanText(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export type HttpUrlResult =
  | { ok: true; url: string | null }
  | { ok: false; error: string };

/** Normalize an optional http(s) URL. Blank -> { ok: true, url: null }. */
export function normalizeHttpUrl(v: unknown, label: string, max = 300): HttpUrlResult {
  const s = cleanText(v);
  if (!s) return { ok: true, url: null };
  if (s.length > max) return { ok: false, error: `${label} is too long.` };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: `${label} must be a valid link starting with http:// or https://.` };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, error: `${label} must start with http:// or https://.` };
  }
  return { ok: true, url: u.toString() };
}

export interface PostInput {
  type: string;
  title: string;
  body?: string | null;
  category?: string | null;
  visibility?: string | null;
  externalUrl?: string | null;
}

export interface NormalizedPost {
  type: CommunityPostType;
  title: string;
  body: string | null;
  category: string | null;
  visibility: PostVisibility;
  externalUrl: string | null;
}

/** Returns normalized post fields or a human-readable error string. */
export function validatePostInput(input: PostInput): NormalizedPost | string {
  if (!POST_TYPE_VALUES.includes(input.type)) return "Choose a valid post type.";
  const title = cleanText(input.title);
  if (!title) return "Give your post a title.";
  if (title.length > POST_LIMITS.titleMax) {
    return `Titles can be at most ${POST_LIMITS.titleMax} characters.`;
  }
  const body = cleanText(input.body ?? "");
  if (body.length > POST_LIMITS.bodyMax) {
    return `Post text can be at most ${POST_LIMITS.bodyMax} characters.`;
  }
  const category = cleanText(input.category ?? "");
  if (category.length > POST_LIMITS.categoryMax) {
    return `Categories can be at most ${POST_LIMITS.categoryMax} characters.`;
  }
  const visibilityRaw = cleanText(input.visibility ?? "public") || "public";
  if (!(POST_VISIBILITIES as readonly string[]).includes(visibilityRaw)) {
    return "Choose who can see this post: everyone, followers, or only you.";
  }
  const external = normalizeHttpUrl(input.externalUrl ?? null, "External link", POST_LIMITS.externalUrlMax);
  if (!external.ok) return external.error;
  return {
    type: input.type as CommunityPostType,
    title,
    body: body || null,
    category: category || null,
    visibility: visibilityRaw as PostVisibility,
    externalUrl: external.url,
  };
}

export interface ProfilePatchInput {
  bio?: unknown;
  websiteUrl?: unknown;
  githubUrl?: unknown;
  portfolioUrl?: unknown;
  twitterUrl?: unknown;
  linkedinUrl?: unknown;
  creatorCategory?: unknown;
  isProfilePublic?: unknown;
  coverPreset?: unknown;
  frameId?: unknown;
}

export interface NormalizedProfilePatch {
  bio?: string | null;
  website_url?: string | null;
  github_url?: string | null;
  portfolio_url?: string | null;
  twitter_url?: string | null;
  linkedin_url?: string | null;
  creator_category?: string | null;
  is_profile_public?: boolean;
  cover_preset?: string | null;
  frame_id?: string | null;
}

export function validateProfilePatch(input: ProfilePatchInput): NormalizedProfilePatch | string {
  const patch: NormalizedProfilePatch = {};
  if (input.bio !== undefined) {
    const bio = cleanText(input.bio);
    if (bio.length > POST_LIMITS.bioMax) {
      return `Bios can be at most ${POST_LIMITS.bioMax} characters.`;
    }
    patch.bio = bio || null;
  }
  if (input.websiteUrl !== undefined) {
    const url = normalizeHttpUrl(input.websiteUrl, "Website", POST_LIMITS.websiteMax);
    if (!url.ok) return url.error;
    patch.website_url = url.url;
  }
  if (input.githubUrl !== undefined) {
    const url = normalizeHttpUrl(input.githubUrl, "GitHub link", POST_LIMITS.websiteMax);
    if (!url.ok) return url.error;
    patch.github_url = url.url;
  }
  if (input.portfolioUrl !== undefined) {
    const url = normalizeHttpUrl(input.portfolioUrl, "Portfolio link", POST_LIMITS.websiteMax);
    if (!url.ok) return url.error;
    patch.portfolio_url = url.url;
  }
  if (input.twitterUrl !== undefined) {
    const url = normalizeHttpUrl(input.twitterUrl, "Twitter / X link", POST_LIMITS.websiteMax);
    if (!url.ok) return url.error;
    patch.twitter_url = url.url;
  }
  if (input.linkedinUrl !== undefined) {
    const url = normalizeHttpUrl(input.linkedinUrl, "LinkedIn link", POST_LIMITS.websiteMax);
    if (!url.ok) return url.error;
    patch.linkedin_url = url.url;
  }
  if (input.creatorCategory !== undefined) {
    const cat = cleanText(input.creatorCategory);
    if (cat.length > POST_LIMITS.categoryMax) {
      return `Categories can be at most ${POST_LIMITS.categoryMax} characters.`;
    }
    patch.creator_category = cat || null;
  }
  if (input.isProfilePublic !== undefined) {
    if (typeof input.isProfilePublic !== "boolean") return "Profile visibility must be on or off.";
    patch.is_profile_public = input.isProfilePublic;
  }
  if (input.coverPreset !== undefined) {
    const preset = cleanText(input.coverPreset);
    if (preset) patch.cover_preset = preset;
  }
  if (input.frameId !== undefined) {
    const frame = cleanText(input.frameId);
    if (frame) patch.frame_id = frame;
  }
  return patch;
}

/* ------------------------------------------------ verification */

export const VERIFICATION_REAPPLY_COOLDOWN_DAYS = 30;

export const VERIFICATION_LIVE_STATUSES = ["pending", "under_review", "more_info_requested"] as const;
export type VerificationStatus =
  | "pending"
  | "under_review"
  | "more_info_requested"
  | "approved"
  | "rejected"
  | "revoked"
  | "withdrawn";

export function isLiveVerificationStatus(status: string): boolean {
  return (VERIFICATION_LIVE_STATUSES as readonly string[]).includes(status);
}

/** After a rejection, can the applicant apply again yet? */
export function reapplyEligible(
  last: { status: string; reapply_after?: string | null } | null,
  now: Date = new Date()
): boolean {
  if (!last) return true;
  if (last.status !== "rejected" && last.status !== "revoked") return true;
  if (!last.reapply_after) return true;
  return new Date(last.reapply_after).getTime() <= now.getTime();
}

export function reapplyAfterFor(now: Date = new Date()): string {
  return new Date(now.getTime() + VERIFICATION_REAPPLY_COOLDOWN_DAYS * 24 * 3600_000).toISOString();
}

export interface VerificationApplicationInput {
  displayName: unknown;
  category?: unknown;
  reason: unknown;
  portfolioUrl?: unknown;
  websiteUrl?: unknown;
  socialLinks?: unknown;
  ownershipStatement?: unknown;
  extraInfo?: unknown;
}

export interface NormalizedVerificationApplication {
  displayName: string;
  category: string | null;
  reason: string;
  portfolioUrl: string | null;
  websiteUrl: string | null;
  socialLinks: string[];
  ownershipStatement: string | null;
  extraInfo: string | null;
}

export function validateVerificationApplication(
  input: VerificationApplicationInput
): NormalizedVerificationApplication | string {
  const displayName = cleanText(input.displayName);
  if (displayName.length < 1 || displayName.length > 80) {
    return "Enter the creator display name (1–80 characters) you want verified.";
  }
  const reason = cleanText(input.reason);
  if (reason.length < 1 || reason.length > 1000) {
    return "Tell us why you’re requesting verification (1–1000 characters).";
  }
  const category = cleanText(input.category ?? "");
  if (category.length > 60) return "Category must be at most 60 characters.";
  const portfolioUrl = normalizeHttpUrl(input.portfolioUrl ?? null, "Portfolio link");
  if (!portfolioUrl.ok) return portfolioUrl.error;
  const websiteUrl = normalizeHttpUrl(input.websiteUrl ?? null, "Website");
  if (!websiteUrl.ok) return websiteUrl.error;

  const socialLinks: string[] = [];
  if (input.socialLinks !== undefined && input.socialLinks !== null) {
    if (!Array.isArray(input.socialLinks)) return "Social links must be a list of links.";
    if (input.socialLinks.length > 5) return "Add at most 5 social profile links.";
    for (const raw of input.socialLinks) {
      const link = normalizeHttpUrl(raw, "Social link");
      if (!link.ok) return link.error;
      if (link.url) socialLinks.push(link.url);
    }
  }
  const ownershipStatement = cleanText(input.ownershipStatement ?? "");
  if (ownershipStatement.length > 1500) return "Ownership statements can be at most 1500 characters.";
  const extraInfo = cleanText(input.extraInfo ?? "");
  if (extraInfo.length > 1500) return "Additional information can be at most 1500 characters.";

  return {
    displayName,
    category: category || null,
    reason,
    portfolioUrl: portfolioUrl.url,
    websiteUrl: websiteUrl.url,
    socialLinks,
    ownershipStatement: ownershipStatement || null,
    extraInfo: extraInfo || null,
  };
}
