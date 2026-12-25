import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { isDeveloperUser } from "@/lib/membership/resolve";
import { getProfiles, shapeCreator, verifiedCreatorIds } from "@/lib/community/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIST_COLS =
  "id, applicant_id, display_name, category, status, created_at, updated_at";

/** GET /api/developer/verification — Developer-only inbox: genuine
 *  status counts + filterable application list. Authorization is
 *  re-verified server-side on every request via the trusted resolver. */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "verification_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "verification_not_configured" }, { status: 503 });
  if (!(await isDeveloperUser(admin, user.id, user.email))) {
    return NextResponse.json({ code: "forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const status = (url.searchParams.get("status") ?? "live").trim();
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 25) || 25));
  const offset = Math.min(500, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));

  const countStatus = async (s: string) => {
    const { count } = await admin
      .from("creator_verification_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", s);
    return count ?? 0;
  };
  const [{ count: activeBadges }, { count: revokedBadges }] = await Promise.all([
    admin.from("creator_verification_badges").select("user_id", { count: "exact", head: true }).eq("status", "active"),
    admin.from("creator_verification_badges").select("user_id", { count: "exact", head: true }).eq("status", "revoked"),
  ]);
  const counts = {
    pending: await countStatus("pending"),
    under_review: await countStatus("under_review"),
    more_info_requested: await countStatus("more_info_requested"),
    approved: await countStatus("approved"),
    rejected: await countStatus("rejected"),
    revoked: await countStatus("revoked"),
    withdrawn: await countStatus("withdrawn"),
    badgesActive: activeBadges ?? 0,
    badgesRevoked: revokedBadges ?? 0,
  };

  let applicantIds: string[] | null = null;
  if (q) {
    const { data: profileHits } = await admin
      .from("profiles")
      .select("id")
      .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
      .limit(50);
    applicantIds = ((profileHits ?? []) as Array<{ id: string }>).map((r) => r.id);
  }

  let query = admin
    .from("creator_verification_requests")
    .select(LIST_COLS)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (status === "live") query = query.in("status", ["pending", "under_review", "more_info_requested"]);
  else if (status !== "all") query = query.eq("status", status);
  if (q) {
    query = applicantIds && applicantIds.length
      ? query.or(`display_name.ilike.%${q}%,applicant_id.in.(${applicantIds.join(",")})`)
      : query.ilike("display_name", `%${q}%`);
  }
  const { data } = await query;
  const rows = (data ?? []) as Array<Record<string, unknown>>;
  const ids = rows.map((r) => String(r.applicant_id));
  const [profiles, verified] = await Promise.all([
    getProfiles(admin, ids),
    verifiedCreatorIds(admin, ids),
  ]);

  // Latest advisory recommendation per request.
  const recommendations = new Map<string, string>();
  if (rows.length) {
    const reqIds = rows.map((r) => String(r.id));
    const { data: assessments } = await admin
      .from("creator_verification_assessments")
      .select("request_id, recommendation, created_at")
      .in("request_id", reqIds)
      .order("created_at", { ascending: false });
    for (const a of (assessments ?? []) as Array<Record<string, unknown>>) {
      const rid = String(a.request_id);
      if (!recommendations.has(rid)) recommendations.set(rid, String(a.recommendation));
    }
  }

  const requests = rows.map((r) => {
    const profile = profiles.get(String(r.applicant_id));
    return {
      id: String(r.id),
      displayName: String(r.display_name),
      category: (r.category as string | null) ?? null,
      status: String(r.status),
      createdAt: String(r.created_at),
      recommendation: recommendations.get(String(r.id)) ?? null,
      applicant: profile
        ? shapeCreator(profile, verified.has(profile.id))
        : null,
    };
  });

  return NextResponse.json({ counts, requests });
}
