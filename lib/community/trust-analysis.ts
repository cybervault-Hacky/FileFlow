/**
 * Deterministic, rule-based trust analysis for Verified Creator
 * applications. NO AI/models/external services — every finding is a
 * transparent rule over real database signals, with an explanation the
 * Developer can audit. The output is ADVISORY ONLY: it never grants or
 * rejects a badge, never invents a trust percentage, and never treats
 * unverified reports as proven misconduct. The Developer decides.
 *
 * Hard guarantees (covered by tests):
 *  - Few followers, a new account, few posts, or no paid membership
 *    NEVER cause a negative recommendation on their own.
 *  - Missing identity evidence → request more information (or manual
 *    review when concerns also exist), not rejection.
 *  - Only repeated CONFIRMED violations can produce a
 *    recommend_rejection, and even then a human makes the final call.
 */

export type TrustRecommendation =
  | "recommend_approval"
  | "recommend_rejection"
  | "request_more_info"
  | "manual_review";

export interface TrustSignal {
  key: string;
  label: string;
  status: "positive" | "neutral" | "concern";
  detail: string;
}

export interface CreatorTrustSignals {
  emailConfirmed: boolean;
  emailDomain: string | null;
  accountCreatedAt: string | null;
  hasBio: boolean;
  hasWebsite: boolean;
  hasCategory: boolean;
  portfolioUrl: string | null;
  websiteUrl: string | null;
  socialLinkCount: number;
  evidenceCount: number;
  hasOwnershipStatement: boolean;
  publishedPosts: number;
  publishedWorkflows: number;
  likesReceived: number;
  bookmarksReceived: number;
  followers: number;
  followsLast24h: number;
  /** User reports against this account — UNVERIFIED by definition. */
  reportsAgainst: number;
  /** Moderation violations confirmed by the platform (upheld). */
  confirmedViolations: number;
}

export interface CreatorTrustAssessment {
  recommendation: TrustRecommendation;
  signals: TrustSignal[];
  concerns: string[];
  missingEvidence: string[];
  historySummary: Record<string, number | string | boolean | null>;
  explanation: string;
}

const FREE_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "aol.com",
  "mail.com",
]);

export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export function analyzeCreatorTrust(
  s: CreatorTrustSignals,
  now: Date = new Date()
): CreatorTrustAssessment {
  const signals: TrustSignal[] = [];
  const concerns: string[] = [];
  const missingEvidence: string[] = [];

  const accountAgeDays = s.accountCreatedAt
    ? Math.max(0, Math.floor((now.getTime() - new Date(s.accountCreatedAt).getTime()) / 86_400_000))
    : null;

  const websiteDomain = domainOf(s.websiteUrl);
  const portfolioDomain = domainOf(s.portfolioUrl);
  const emailDomain = (s.emailDomain ?? "").toLowerCase() || null;
  const claimedDomain = websiteDomain ?? portfolioDomain;
  const domainMismatch = Boolean(
    claimedDomain &&
      emailDomain &&
      !FREE_MAIL_DOMAINS.has(emailDomain) &&
      claimedDomain !== emailDomain
  );

  // --- identity evidence ---
  if (s.emailConfirmed) {
    signals.push({ key: "email", label: "Email confirmed", status: "positive", detail: "The account email address is confirmed." });
  } else {
    signals.push({ key: "email", label: "Email not confirmed", status: "concern", detail: "The account email address has not been confirmed." });
    missingEvidence.push("Confirm the account email address, or provide an official email-domain proof.");
  }

  if (!s.portfolioUrl && !s.websiteUrl) {
    signals.push({ key: "portfolio", label: "No portfolio or website", status: "concern", detail: "Neither a portfolio nor a website URL was provided." });
    missingEvidence.push("Provide a portfolio or official website that shows control of the creator identity.");
  } else if (claimedDomain) {
    if (domainMismatch) {
      signals.push({ key: "portfolio", label: "Domain mismatch", status: "concern", detail: `Claimed domain (${claimedDomain}) does not match the account email domain (${emailDomain}).` });
      concerns.push("The claimed portfolio/website domain does not match the account email domain — identity control needs manual verification.");
    } else if (emailDomain && !FREE_MAIL_DOMAINS.has(emailDomain) && claimedDomain === emailDomain) {
      signals.push({ key: "portfolio", label: "Domain control matches email", status: "positive", detail: `Portfolio/website domain (${claimedDomain}) matches the account email domain.` });
    } else {
      signals.push({ key: "portfolio", label: "Portfolio provided", status: "positive", detail: "A portfolio or website URL was provided for review." });
    }
  }

  if (s.evidenceCount > 0 || s.socialLinkCount > 0) {
    signals.push({ key: "evidence", label: "Supporting evidence provided", status: "positive", detail: `${s.evidenceCount} evidence item(s) and ${s.socialLinkCount} public profile link(s) supplied.` });
  } else {
    signals.push({ key: "evidence", label: "No supporting evidence", status: "neutral", detail: "No evidence links or public profile links were supplied." });
    missingEvidence.push("Add supporting evidence or public profile links that corroborate the creator identity.");
  }

  if (s.hasOwnershipStatement) {
    signals.push({ key: "ownership", label: "Ownership statement included", status: "positive", detail: "The applicant explained their original work." });
  } else {
    signals.push({ key: "ownership", label: "No ownership statement", status: "neutral", detail: "No explanation of original work was included." });
    missingEvidence.push("Explain how the published work is original (ownership statement).");
  }

  if (s.hasBio && s.hasCategory) {
    signals.push({ key: "profile", label: "Complete creator profile", status: "positive", detail: "Bio and creator category are filled in." });
  } else {
    signals.push({ key: "profile", label: "Profile incomplete", status: "neutral", detail: "Bio and/or creator category are missing." });
  }

  // --- creator history (informational; never a blocker by itself) ---
  signals.push({
    key: "history",
    label: "Creator history",
    status: s.publishedPosts > 0 ? "positive" : "neutral",
    detail: `${s.publishedPosts} published post(s), ${s.publishedWorkflows} published workflow(s), ${s.likesReceived} like(s) and ${s.bookmarksReceived} bookmark(s) received.`,
  });
  signals.push({
    key: "account_age",
    label: "Account age",
    status: "neutral",
    detail: accountAgeDays === null ? "Account creation date unavailable." : `Account is ${accountAgeDays} day(s) old. Account age alone never decides verification.`,
  });
  signals.push({
    key: "followers",
    label: "Followers",
    status: "neutral",
    detail: `${s.followers} follower(s). Follower count never decides verification.`,
  });

  // --- safety & integrity ---
  if (s.confirmedViolations > 0) {
    signals.push({ key: "violations", label: "Confirmed violations", status: "concern", detail: `${s.confirmedViolations} confirmed moderation violation(s) on record.` });
    concerns.push(`${s.confirmedViolations} confirmed moderation violation(s) on record — review before any approval.`);
  } else {
    signals.push({ key: "violations", label: "No confirmed violations", status: "positive", detail: "No confirmed moderation violations on record." });
  }

  if (s.reportsAgainst > 0) {
    signals.push({
      key: "reports",
      label: "User reports (unverified)",
      status: "neutral",
      detail: `${s.reportsAgainst} user report(s) exist. Unverified reports are not treated as proven misconduct.`,
    });
  }

  if (s.followsLast24h >= 50) {
    signals.push({ key: "follow_velocity", label: "Rapid follow activity", status: "concern", detail: `${s.followsLast24h} follows in the last 24 hours — possible spam behaviour.` });
    concerns.push("Unusually rapid follow activity in the last 24 hours (spam signal).");
  }

  // --- recommendation (advisory only; a human always decides) ---
  let recommendation: TrustRecommendation;
  if (s.confirmedViolations >= 3) {
    recommendation = "recommend_rejection";
  } else if (concerns.length > 0) {
    recommendation = "manual_review";
  } else if (missingEvidence.length > 0) {
    recommendation = "request_more_info";
  } else if (s.emailConfirmed && (s.portfolioUrl || s.websiteUrl) && s.publishedPosts >= 1) {
    recommendation = "recommend_approval";
  } else {
    recommendation = "manual_review";
  }

  const explanationParts: string[] = [
    recommendation === "recommend_approval" &&
      "Identity evidence is present (confirmed email plus portfolio/website) and there are no safety concerns, so approval can be recommended — the final decision is still the Developer's.",
    recommendation === "recommend_rejection" &&
      "Repeated confirmed violations are on record, so rejection can be recommended — the final decision is still the Developer's.",
    recommendation === "request_more_info" &&
      "No safety concerns were found, but identity evidence is incomplete; request the missing items listed before deciding.",
    recommendation === "manual_review" &&
      "Some signals need a human look (see concerns/missing evidence). Automation makes no decision here.",
    domainMismatch && "Note: the claimed domain does not match the email domain — consistent public identity still needs to be established.",
    "Follower count, account age, post count, and membership tier were not used as approval or rejection reasons.",
  ].filter((x): x is string => Boolean(x));

  return {
    recommendation,
    signals,
    concerns,
    missingEvidence,
    historySummary: {
      accountAgeDays,
      publishedPosts: s.publishedPosts,
      publishedWorkflows: s.publishedWorkflows,
      likesReceived: s.likesReceived,
      bookmarksReceived: s.bookmarksReceived,
      followers: s.followers,
      followsLast24h: s.followsLast24h,
      reportsAgainstUnverified: s.reportsAgainst,
      confirmedViolations: s.confirmedViolations,
      emailConfirmed: s.emailConfirmed,
      evidenceCount: s.evidenceCount,
      socialLinkCount: s.socialLinkCount,
    },
    explanation: explanationParts.join(" "),
  };
}
