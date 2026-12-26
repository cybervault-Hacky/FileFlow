import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { POST_LIMITS, validatePostInput } from "@/lib/community/policy";
import { countSince, minutesAgoISO, POST_COLS, shapePosts, getProfile, type CommunityPostRow } from "@/lib/community/server";
import { validateSavedWorkflow } from "@/lib/workflows/workflow";
import { notifyUser } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const POSTS_MAX_PER_HOUR = 20;

async function authed() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: NextResponse.json({ code: "unauthorized" }, { status: 401 }) };
  const admin = getSupabaseAdminClient();
  if (!admin) return { error: NextResponse.json({ code: "community_not_configured" }, { status: 503 }) };
  return { user: userData.user, admin };
}

/**
 * Validate + normalize a published-workflow configuration. Structural
 * validation only (developer-tier limits): the importing user's own
 * tier limits apply when they save it into their Workflow Builder.
 * Stored config is exactly what validateSavedWorkflow returns — steps
 * only, never file contents or URLs.
 */
export function normalizeWorkflowConfig(
  raw: unknown,
  title: string
): { name: string; steps: unknown[] } | string {
  const cfg = (raw ?? null) as { steps?: unknown } | null;
  if (!cfg || !Array.isArray(cfg.steps) || cfg.steps.length === 0) {
    return "Attach a workflow with at least one step to publish it.";
  }
  if (cfg.steps.length > POST_LIMITS.workflowStepsMax) {
    return `Published workflows can have at most ${POST_LIMITS.workflowStepsMax} steps.`;
  }
  const saved = validateSavedWorkflow({ name: title, steps: cfg.steps, packageZip: false }, "developer");
  if (typeof saved === "string") return saved;
  return { name: saved.name, steps: saved.steps as unknown[] };
}

/** POST /api/community/posts — create a draft or publish a post.
 *  Nothing is ever auto-published: status follows the explicit choice. */
export async function POST(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  const normalized = validatePostInput({
    type: String(body.type ?? ""),
    title: String(body.title ?? ""),
    body: (body.body as string | null) ?? null,
    category: (body.category as string | null) ?? null,
    visibility: (body.visibility as string | null) ?? null,
    externalUrl: (body.externalUrl as string | null) ?? null,
  });
  if (typeof normalized === "string") {
    return NextResponse.json({ code: "invalid_post", message: normalized }, { status: 400 });
  }

  let workflowConfig: { name: string; steps: unknown[] } | null = null;
  if (normalized.type === "workflow") {
    const cfg = normalizeWorkflowConfig(body.workflowConfig, normalized.title);
    if (typeof cfg === "string") {
      return NextResponse.json({ code: "invalid_workflow", message: cfg }, { status: 400 });
    }
    workflowConfig = cfg;
  }

  const recent = await countSince(admin, "community_posts", "author_id", user.id, minutesAgoISO(60));
  if (recent >= POSTS_MAX_PER_HOUR) {
    return NextResponse.json({ code: "rate_limited", message: "You’re posting too quickly right now. Please wait a little and try again." }, { status: 429 });
  }

  const publish = body.status === "published";
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("community_posts")
    .insert({
      author_id: user.id,
      type: normalized.type,
      title: normalized.title,
      body: normalized.body,
      category: normalized.category,
      visibility: normalized.visibility,
      external_url: normalized.externalUrl,
      workflow_config: workflowConfig,
      status: publish ? "published" : "draft",
      published_at: publish ? now : null,
    })
    .select(POST_COLS)
    .single();
  if (error || !data) return NextResponse.json({ code: "post_failed" }, { status: 500 });

  if (publish && normalized.visibility === "public") {
    // Asynchronously notify followers; errors swallowed inside notifyUser
    (async () => {
      try {
        const { data: followers } = await admin
          .from("creator_follows")
          .select("follower_id")
          .eq("followee_id", user.id)
          .eq("status", "accepted")
          .limit(100);

        // Defense-in-depth: query blocks in either direction
        const { data: blocks } = await admin
          .from("blocks")
          .select("blocker_id, blocked_id")
          .or(`blocker_id.eq.${user.id},blocked_id.eq.${user.id}`);

        const blockedSet = new Set<string>();
        for (const b of (blocks ?? []) as Array<{ blocker_id: string; blocked_id: string }>) {
          blockedSet.add(b.blocker_id === user.id ? b.blocked_id : b.blocker_id);
        }

        const myProfile = await getProfile(admin, user.id);
        const myName = myProfile?.display_name?.trim() || myProfile?.username || "A creator you follow";

        for (const f of (followers ?? []) as Array<{ follower_id: string }>) {
          if (f.follower_id !== user.id && !blockedSet.has(f.follower_id)) {
            await notifyUser(admin, {
              userId: f.follower_id,
              type: "following_post_published",
              category: "community",
              title: "New post from a creator you follow",
              body: `${myName} published: “${normalized.title.slice(0, 80)}”`,
              link: `/app/community/post/${data.id}`,
              actorId: user.id,
              entityId: data.id,
            });
          }
        }
      } catch {
        /* non-blocking */
      }
    })().catch(() => {});
  }

  const [shaped] = await shapePosts(admin, [data as CommunityPostRow], user.id, {
    includeWorkflowConfig: true,
  });
  return NextResponse.json({ post: shaped }, { status: 201 });
}

/** GET /api/community/posts?mine=1 — my own posts incl. drafts. */
export async function GET(request: Request) {
  const ctx = await authed();
  if ("error" in ctx) return ctx.error;
  const { user, admin } = ctx;
  const url = new URL(request.url);
  if (url.searchParams.get("mine") !== "1") {
    return NextResponse.json({ code: "invalid_request" }, { status: 400 });
  }
  const limit = Math.min(24, Math.max(1, Number(url.searchParams.get("limit") ?? 12) || 12));
  const offset = Math.min(500, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0));
  const { data } = await admin
    .from("community_posts")
    .select(POST_COLS)
    .eq("author_id", user.id)
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);
  const posts = await shapePosts(admin, (data ?? []) as CommunityPostRow[], user.id);
  return NextResponse.json({ posts });
}
