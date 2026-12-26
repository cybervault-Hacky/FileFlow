import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  ONBOARDING_TASKS_TEMPLATE,
  type OnboardingState,
  type OnboardingTask,
} from "@/lib/onboarding/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/onboarding — calculate authoritative onboarding task progress from real application state */
export async function GET() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "onboarding_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "onboarding_not_configured" }, { status: 503 });

  // Query real application state across authoritative tables in parallel
  const [
    profileRes,
    historyRes,
    pinnedRes,
    bookmarkToolsRes,
    collectionsRes,
    workflowPostsRes,
    workspaceSectionsRes,
    sharesRes,
    prefsRes,
  ] = await Promise.all([
    admin.from("profiles").select("display_name, bio, avatar_id, avatar_url").eq("id", user.id).maybeSingle(),
    admin.from("file_history").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "completed"),
    admin.from("user_pinned_tools").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    admin.from("user_bookmarks").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("item_type", "tool"),
    admin.from("community_collections").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
    admin.from("community_posts").select("id", { count: "exact", head: true }).eq("author_id", user.id).eq("type", "workflow").eq("status", "published"),
    admin.from("user_workspace_sections").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    admin.from("file_shares").select("id", { count: "exact", head: true }).eq("sender_id", user.id),
    admin.from("user_onboarding_preferences").select("is_dismissed, celebration_shown, explored_tools, explored_community").eq("user_id", user.id).maybeSingle(),
  ]);

  const profile = profileRes.data;
  const prefs = prefsRes.data;

  // Compute task completions from actual data
  const isProfileComplete = Boolean(
    profile?.display_name && profile.display_name.trim().length > 0 &&
    profile?.bio && profile.bio.trim().length > 0
  );

  const isAvatarAdded = Boolean(
    profile?.avatar_url ||
    (profile?.avatar_id && profile.avatar_id !== "free-default")
  );

  const isFirstOperationDone = (historyRes.count ?? 0) > 0;
  const isToolPinned = (pinnedRes.count ?? 0) > 0 || (bookmarkToolsRes.count ?? 0) > 0;
  const isCollectionCreated = (collectionsRes.count ?? 0) > 0;
  const isWorkflowPublished = (workflowPostsRes.count ?? 0) > 0;
  const isWorkspaceSetup = (workspaceSectionsRes.count ?? 0) > 0 || (pinnedRes.count ?? 0) > 0;
  const isSharingExplored = (sharesRes.count ?? 0) > 0;
  const isToolsExplored = Boolean(prefs?.explored_tools) || isFirstOperationDone;
  const isCommunityExplored = Boolean(prefs?.explored_community) || isWorkflowPublished;

  const completionMap: Record<string, boolean> = {
    profile_complete: isProfileComplete,
    avatar_added: isAvatarAdded,
    explore_tools: isToolsExplored,
    first_file_operation: isFirstOperationDone,
    pin_favorite_tool: isToolPinned,
    create_collection: isCollectionCreated,
    explore_community: isCommunityExplored,
    publish_workflow: isWorkflowPublished,
    setup_workspace: isWorkspaceSetup,
    explore_sharing: isSharingExplored,
  };

  const tasks: OnboardingTask[] = ONBOARDING_TASKS_TEMPLATE.map((tpl) => ({
    ...tpl,
    completed: Boolean(completionMap[tpl.id]),
  }));

  const completedCount = tasks.filter((t) => t.completed).length;
  const totalCount = tasks.length;

  const requiredTasks = tasks.filter((t) => !t.isOptional);
  const requiredCompletedCount = requiredTasks.filter((t) => t.completed).length;
  const requiredTotalCount = requiredTasks.length;

  const percentage = Math.round((requiredCompletedCount / requiredTotalCount) * 100);
  const isComplete = requiredCompletedCount === requiredTotalCount;

  const state: OnboardingState = {
    tasks,
    completedCount,
    totalCount,
    requiredCompletedCount,
    requiredTotalCount,
    percentage,
    isDismissed: Boolean(prefs?.is_dismissed),
    celebrationShown: Boolean(prefs?.celebration_shown),
    isComplete,
  };

  return NextResponse.json(state);
}

/** PATCH /api/onboarding — update onboarding dismissal, celebration, or exploration preferences */
export async function PATCH(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "onboarding_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "onboarding_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as {
    isDismissed?: boolean;
    celebrationShown?: boolean;
    exploredTools?: boolean;
    exploredCommunity?: boolean;
    action?: string;
    taskId?: string;
  };

  const patch: Record<string, unknown> = {
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };

  if (typeof body.isDismissed === "boolean") {
    patch.is_dismissed = body.isDismissed;
  }
  if (body.action === "dismiss") {
    patch.is_dismissed = true;
  }
  if (body.action === "reopen") {
    patch.is_dismissed = false;
  }

  if (typeof body.celebrationShown === "boolean") {
    patch.celebration_shown = body.celebrationShown;
  }
  if (body.action === "mark_celebration_seen") {
    patch.celebration_shown = true;
  }

  if (
    typeof body.exploredTools === "boolean" ||
    body.action === "explore_tools" ||
    (body.action === "mark_explored" && (body.taskId === "explore_tools" || body.taskId === "explore-tools"))
  ) {
    patch.explored_tools = true;
  }

  if (
    typeof body.exploredCommunity === "boolean" ||
    body.action === "explore_community" ||
    (body.action === "mark_explored" && (body.taskId === "explore_community" || body.taskId === "explore-community"))
  ) {
    patch.explored_community = true;
  }

  const { error } = await admin
    .from("user_onboarding_preferences")
    .upsert(patch, { onConflict: "user_id" });

  if (error) {
    return NextResponse.json({ code: "update_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, patch });
}

/** POST /api/onboarding — reset onboarding markers or reopen on dashboard */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ code: "onboarding_not_configured" }, { status: 503 });

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const admin = getSupabaseAdminClient();
  if (!admin) return NextResponse.json({ code: "onboarding_not_configured" }, { status: 503 });

  const body = (await request.json().catch(() => ({}))) as { action?: string };

  if (body.action === "reset") {
    // Reset dismissal, celebration, and exploration markers
    await admin.from("user_onboarding_preferences").upsert(
      {
        user_id: user.id,
        is_dismissed: false,
        celebration_shown: false,
        explored_tools: false,
        explored_community: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    return NextResponse.json({ ok: true, reset: true });
  }

  await admin.from("user_onboarding_preferences").upsert(
    {
      user_id: user.id,
      is_dismissed: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  return NextResponse.json({ ok: true, isDismissed: false });
}
