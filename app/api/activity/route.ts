import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { toolBySlug, formatBytes } from "@/lib/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ActivityTimelineItem {
  id: string;
  category: "processing" | "sharing" | "community" | "account" | "security";
  type: string;
  title: string;
  description: string;
  status: "completed" | "failed" | "active" | "revoked";
  timestamp: string;
  dateLabel: string;
  groupLabel: "Today" | "Yesterday" | "This Week" | "This Month" | "Earlier";
  canDelete: boolean;
  link?: string | null;
  metadata?: Record<string, unknown>;
}

function getGroupLabel(date: Date, now: Date): "Today" | "Yesterday" | "This Week" | "This Month" | "Earlier" {
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays === 0 && now.getDate() === date.getDate()) return "Today";
  if (diffDays <= 1) return "Yesterday";
  if (diffDays < 7) return "This Week";
  if (diffDays < 30) return "This Month";
  return "Earlier";
}

/** GET /api/activity — aggregated genuine user activity timeline with real multi-source pagination */
export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "activity_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "activity_not_configured" }, { status: 503 });

  const url = new URL(request.url);
  const categoryFilter = (url.searchParams.get("category") ?? "all").toLowerCase().trim();
  const search = (url.searchParams.get("search") ?? "").toLowerCase().trim();
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 25) || 25));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);

  const items: ActivityTimelineItem[] = [];
  const now = new Date();
  let totalCount = 0;

  if (categoryFilter === "processing") {
    // Dedicated processing history pagination
    const { data: historyRows, count } = await admin
      .from("file_history")
      .select("id, tool_type, original_filename, output_filename, file_size_before, file_size_after, status, created_at", { count: "exact" })
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    totalCount = count ?? 0;
    for (const r of historyRows ?? []) {
      const tool = toolBySlug(r.tool_type);
      const isCompleted = r.status === "completed";
      const fileDesc = [
        r.original_filename,
        r.file_size_before ? formatBytes(r.file_size_before) : null,
        r.file_size_after ? `→ ${formatBytes(r.file_size_after)}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      const date = new Date(r.created_at);
      items.push({
        id: `proc:${r.id}`,
        category: "processing",
        type: "file_processing",
        title: `${tool.title} ${isCompleted ? "Completed" : "Failed"}`,
        description: fileDesc || (isCompleted ? "Processed file" : "File operation failed"),
        status: isCompleted ? "completed" : "failed",
        timestamp: r.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: true,
        link: `/app/tools/${r.tool_type}`,
        metadata: {
          toolSlug: r.tool_type,
          originalName: r.original_filename,
          outputName: r.output_filename,
        },
      });
    }
  } else if (categoryFilter === "sharing") {
    // Dedicated sharing pagination
    const { data: shareRows, count } = await admin
      .from("file_shares")
      .select("id, filename, size_bytes, download_count, status, expires_at, sender_id, created_at", { count: "exact" })
      .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    totalCount = count ?? 0;
    for (const s of shareRows ?? []) {
      const isRevoked = s.status === "revoked";
      const isSender = s.sender_id === user.id;
      const desc = `${formatBytes(s.size_bytes)} · ${s.download_count ?? 0} download(s)`;
      const date = new Date(s.created_at);
      items.push({
        id: `share:${s.id}`,
        category: "sharing",
        type: "file_shared",
        title: isRevoked
          ? `Revoked File Share: ${s.filename}`
          : isSender
          ? `Sent File Share: ${s.filename}`
          : `Received File Share: ${s.filename}`,
        description: desc,
        status: isRevoked ? "revoked" : "active",
        timestamp: s.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: isSender,
        link: `/app/chat`,
        metadata: {
          shareId: s.id,
          downloadCount: s.download_count,
        },
      });
    }
  } else if (categoryFilter === "community") {
    // Dedicated community posts pagination
    const { data: postRows, count } = await admin
      .from("community_posts")
      .select("id, type, title, created_at", { count: "exact" })
      .eq("author_id", user.id)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    totalCount = count ?? 0;
    for (const p of postRows ?? []) {
      const typeLabel =
        p.type === "workflow"
          ? "Published Workflow"
          : p.type === "resource"
          ? "Published Resource"
          : `Published ${p.type.replace("_", " ")}`;

      const date = new Date(p.created_at);
      items.push({
        id: `post:${p.id}`,
        category: "community",
        type: `post_${p.type}`,
        title: `${typeLabel}: ${p.title}`,
        description: `Community publication on FileFlow`,
        status: "completed",
        timestamp: p.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: false,
        link: `/app/community/post/${p.id}`,
        metadata: {
          postId: p.id,
          postType: p.type,
        },
      });
    }
  } else if (categoryFilter === "account" || categoryFilter === "security") {
    // Dedicated account or security notifications pagination
    const cat = categoryFilter;
    const { data: notifRows, count } = await admin
      .from("notifications")
      .select("id, category, type, title, body, link, created_at", { count: "exact" })
      .eq("user_id", user.id)
      .eq("category", cat)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    totalCount = count ?? 0;
    for (const n of notifRows ?? []) {
      const date = new Date(n.created_at);
      items.push({
        id: `notif:${n.id}`,
        category: cat,
        type: n.type,
        title: n.title,
        description: n.body || "Account event recorded",
        status: "completed",
        timestamp: n.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: true,
        link: n.link ?? "/app/settings",
      });
    }
  } else {
    // categoryFilter === "all": Multi-source pagination
    // Fetch depth guaranteed to contain all items in the top (offset + limit) overall
    const fetchDepth = offset + limit;

    const [histRes, shareRes, postRes, notifRes] = await Promise.all([
      admin
        .from("file_history")
        .select("id, tool_type, original_filename, output_filename, file_size_before, file_size_after, status, created_at", { count: "exact" })
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .range(0, fetchDepth - 1),
      admin
        .from("file_shares")
        .select("id, filename, size_bytes, download_count, status, expires_at, sender_id, created_at", { count: "exact" })
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .range(0, fetchDepth - 1),
      admin
        .from("community_posts")
        .select("id, type, title, created_at", { count: "exact" })
        .eq("author_id", user.id)
        .order("created_at", { ascending: false })
        .range(0, fetchDepth - 1),
      admin
        .from("notifications")
        .select("id, category, type, title, body, link, created_at", { count: "exact" })
        .eq("user_id", user.id)
        .in("category", ["account", "security", "membership"])
        .order("created_at", { ascending: false })
        .range(0, fetchDepth - 1),
    ]);

    totalCount = (histRes.count ?? 0) + (shareRes.count ?? 0) + (postRes.count ?? 0) + (notifRes.count ?? 0);

    // 1. Processing history
    for (const r of histRes.data ?? []) {
      const tool = toolBySlug(r.tool_type);
      const isCompleted = r.status === "completed";
      const fileDesc = [
        r.original_filename,
        r.file_size_before ? formatBytes(r.file_size_before) : null,
        r.file_size_after ? `→ ${formatBytes(r.file_size_after)}` : null,
      ]
        .filter(Boolean)
        .join(" · ");

      const date = new Date(r.created_at);
      items.push({
        id: `proc:${r.id}`,
        category: "processing",
        type: "file_processing",
        title: `${tool.title} ${isCompleted ? "Completed" : "Failed"}`,
        description: fileDesc || (isCompleted ? "Processed file" : "File operation failed"),
        status: isCompleted ? "completed" : "failed",
        timestamp: r.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: true,
        link: `/app/tools/${r.tool_type}`,
        metadata: {
          toolSlug: r.tool_type,
          originalName: r.original_filename,
          outputName: r.output_filename,
        },
      });
    }

    // 2. Shares
    for (const s of shareRes.data ?? []) {
      const isRevoked = s.status === "revoked";
      const isSender = s.sender_id === user.id;
      const desc = `${formatBytes(s.size_bytes)} · ${s.download_count ?? 0} download(s)`;
      const date = new Date(s.created_at);
      items.push({
        id: `share:${s.id}`,
        category: "sharing",
        type: "file_shared",
        title: isRevoked
          ? `Revoked File Share: ${s.filename}`
          : isSender
          ? `Sent File Share: ${s.filename}`
          : `Received File Share: ${s.filename}`,
        description: desc,
        status: isRevoked ? "revoked" : "active",
        timestamp: s.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: isSender,
        link: `/app/chat`,
        metadata: {
          shareId: s.id,
          downloadCount: s.download_count,
        },
      });
    }

    // 3. Community posts
    for (const p of postRes.data ?? []) {
      const typeLabel =
        p.type === "workflow"
          ? "Published Workflow"
          : p.type === "resource"
          ? "Published Resource"
          : `Published ${p.type.replace("_", " ")}`;

      const date = new Date(p.created_at);
      items.push({
        id: `post:${p.id}`,
        category: "community",
        type: `post_${p.type}`,
        title: `${typeLabel}: ${p.title}`,
        description: `Community publication on FileFlow`,
        status: "completed",
        timestamp: p.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: false,
        link: `/app/community/post/${p.id}`,
        metadata: {
          postId: p.id,
          postType: p.type,
        },
      });
    }

    // 4. Notifications
    for (const n of notifRes.data ?? []) {
      const date = new Date(n.created_at);
      const cat = n.category === "security" ? "security" : "account";
      items.push({
        id: `notif:${n.id}`,
        category: cat,
        type: n.type,
        title: n.title,
        description: n.body || "Account event recorded",
        status: "completed",
        timestamp: n.created_at,
        dateLabel: date.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
        groupLabel: getGroupLabel(date, now),
        canDelete: true,
        link: n.link ?? "/app/settings",
      });
    }

    // Sort combined records descending by timestamp
    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  // Search filtering
  const filtered = search
    ? items.filter(
        (i) =>
          i.title.toLowerCase().includes(search) ||
          i.description.toLowerCase().includes(search)
      )
    : items;

  // Pagination slice for multi-source, or direct for single category
  const paged = categoryFilter === "all" || search ? filtered.slice(offset, offset + limit) : filtered;
  const hasMore = offset + limit < (search ? filtered.length : totalCount);

  return NextResponse.json({
    activities: paged,
    totalCount: search ? filtered.length : totalCount,
    hasMore,
  });
}

/** DELETE /api/activity { id: string } — clear an activity record where allowed */
export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "activity_not_configured" }, { status: 503 });
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "activity_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { id?: string } | null;
  const rawId = typeof body?.id === "string" ? body.id : null;
  if (!rawId) {
    return NextResponse.json({ code: "invalid_id" }, { status: 400 });
  }

  const [prefix, actualId] = rawId.split(":");
  if (prefix === "proc") {
    await admin.from("file_history").delete().eq("id", actualId).eq("user_id", user.id);
  } else if (prefix === "share") {
    await admin.from("file_shares").update({ status: "revoked" }).eq("id", actualId).eq("sender_id", user.id);
  } else if (prefix === "notif") {
    await admin.from("notifications").update({ is_dismissed: true }).eq("id", actualId).eq("user_id", user.id);
  }

  return NextResponse.json({ ok: true });
}
