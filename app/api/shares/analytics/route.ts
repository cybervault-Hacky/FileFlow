import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { effectiveShareStatus } from "@/lib/social/share-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ShareAnalyticsSummary {
  totalViews: number;
  totalDownloads: number;
  totalExpiredAttempts: number;
  totalLimitReached: number;
  dailyTrend: Array<{ date: string; views: number; downloads: number }>;
  sharesBreakdown: Array<{
    id: string;
    filename: string;
    sizeBytes: number;
    downloadCount: number;
    maxDownloads: number | null;
    views: number;
    status: string;
    createdAt: string;
  }>;
  recentEvents: Array<{
    id: string;
    shareId: string;
    filename: string;
    eventType: "view" | "download" | "expired_attempt" | "limit_reached";
    createdAt: string;
  }>;
}

/** GET /api/shares/analytics?shareId=...&range=7d|30d|all
 *  Sender-only access to genuine file share analytics without private data leakage. */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "sharing_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const filterShareId = url.searchParams.get("shareId");
  const range = url.searchParams.get("range") ?? "30d";

  // 1. Fetch user's sent shares
  let sharesQuery = admin
    .from("file_shares")
    .select("id, filename, size_bytes, download_count, max_downloads, expires_at, status, created_at")
    .eq("sender_id", user.id);

  if (filterShareId) {
    sharesQuery = sharesQuery.eq("id", filterShareId);
  }

  const { data: sharesData, error: sharesErr } = await sharesQuery.order("created_at", { ascending: false });
  if (sharesErr || !sharesData) {
    return NextResponse.json({ code: "shares_fetch_failed" }, { status: 500 });
  }

  type ShareRow = {
    id: string;
    filename: string;
    size_bytes: number;
    download_count: number | null;
    max_downloads: number | null;
    expires_at: string | null;
    status: string;
    created_at: string;
  };

  const shares = sharesData as ShareRow[];
  if (!shares.length) {
    return NextResponse.json({
      totalViews: 0,
      totalDownloads: 0,
      totalExpiredAttempts: 0,
      totalLimitReached: 0,
      dailyTrend: [],
      sharesBreakdown: [],
      recentEvents: [],
    } satisfies ShareAnalyticsSummary);
  }

  const shareIds = shares.map((s) => s.id);
  const shareMap = new Map<string, ShareRow>(shares.map((s) => [s.id, s]));

  // Date range cutoff
  let cutoffDate: Date | null = null;
  if (range === "7d") {
    cutoffDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  } else if (range === "30d") {
    cutoffDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  }

  // 2. Fetch analytics events
  let eventsQuery = admin
    .from("share_analytics_events")
    .select("id, share_id, event_type, created_at")
    .in("share_id", shareIds)
    .order("created_at", { ascending: false });

  if (cutoffDate) {
    eventsQuery = eventsQuery.gte("created_at", cutoffDate.toISOString());
  }

  const { data: eventsData } = await eventsQuery.limit(500);

  type EventRow = {
    id: string;
    share_id: string;
    event_type: "view" | "download" | "expired_attempt" | "limit_reached";
    created_at: string;
  };

  const events = (eventsData ?? []) as EventRow[];

  let totalViews = 0;
  let totalDownloads = 0;
  let totalExpiredAttempts = 0;
  let totalLimitReached = 0;

  const viewsByShare = new Map<string, number>();
  const dayMap = new Map<string, { views: number; downloads: number }>();

  for (const ev of events) {
    const dayKey = ev.created_at.slice(0, 10);
    const dayEntry = dayMap.get(dayKey) ?? { views: 0, downloads: 0 };

    if (ev.event_type === "view") {
      totalViews++;
      viewsByShare.set(ev.share_id, (viewsByShare.get(ev.share_id) ?? 0) + 1);
      dayEntry.views++;
    } else if (ev.event_type === "download") {
      totalDownloads++;
      dayEntry.downloads++;
    } else if (ev.event_type === "expired_attempt") {
      totalExpiredAttempts++;
    } else if (ev.event_type === "limit_reached") {
      totalLimitReached++;
    }

    dayMap.set(dayKey, dayEntry);
  }

  // Generate sorted daily trend for charts
  const dailyTrend = Array.from(dayMap.entries())
    .map(([date, counts]) => ({ date, views: counts.views, downloads: counts.downloads }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Per-share breakdown
  const sharesBreakdown = shares.map((s) => {
    const effStatus = effectiveShareStatus({
      status: s.status,
      expires_at: s.expires_at,
      download_count: s.download_count,
      max_downloads: s.max_downloads,
    });

    return {
      id: s.id,
      filename: s.filename,
      sizeBytes: Number(s.size_bytes ?? 0),
      downloadCount: Number(s.download_count ?? 0),
      maxDownloads: s.max_downloads,
      views: viewsByShare.get(s.id) ?? 0,
      status: effStatus,
      createdAt: s.created_at,
    };
  });

  // Recent 20 events
  const recentEvents = events.slice(0, 20).map((ev) => ({
    id: ev.id,
    shareId: ev.share_id,
    filename: shareMap.get(ev.share_id)?.filename ?? "Unknown file",
    eventType: ev.event_type,
    createdAt: ev.created_at,
  }));

  return NextResponse.json({
    totalViews,
    totalDownloads,
    totalExpiredAttempts,
    totalLimitReached,
    dailyTrend,
    sharesBreakdown,
    recentEvents,
  } satisfies ShareAnalyticsSummary);
}
