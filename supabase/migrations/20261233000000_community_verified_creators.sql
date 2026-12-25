-- Phase C: FileFlow Community + Verified Creator Program (additive only).
--   * Creator profiles extend `profiles` with bio/portfolio/category and a
--     public/private switch (default public — existing rows unaffected).
--   * One-way creator follows (separate from mutual friendships), with
--     'pending' requests for private profiles.
--   * Community posts with drafts, visibility (public/followers/private),
--     controlled assets in a NEW private bucket (`community-assets`,
--     service-role only — `shared-files` is untouched), and published
--     workflow CONFIGURATIONS (never private files/URLs).
--   * Likes, bookmarks, collections (+items).
--   * Verified Creator program: applications, evidence, deterministic
--     trust assessments (advisory only), badges, and an append-only
--     audit trail. Verification tables have RLS enabled with NO client
--     policies (deny-all): every access goes through API routes that
--     verify the applicant or the Developer server-side.
-- Community is 100% free: nothing here touches pricing, credits,
-- memberships, or entitlements.

-- ---------------------------------------------------------- profiles
alter table public.profiles
  add column if not exists bio text
    check (bio is null or char_length(bio) <= 280),
  add column if not exists website_url text
    check (website_url is null or char_length(website_url) <= 300),
  add column if not exists creator_category text
    check (creator_category is null or char_length(creator_category) <= 60),
  add column if not exists is_profile_public boolean not null default true;

comment on column public.profiles.is_profile_public is 'Creator profile privacy: private profiles require follow approval and hide posts from non-followers (enforced in APIs + post RLS).';

-- ---------------------------------------------------------- creator_follows
create table if not exists public.creator_follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references auth.users (id) on delete cascade,
  followee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'accepted'
    check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (follower_id <> followee_id),
  unique (follower_id, followee_id)
);
create index if not exists creator_follows_followee_idx
  on public.creator_follows (followee_id, status, created_at desc);
create index if not exists creator_follows_follower_idx
  on public.creator_follows (follower_id, status, created_at desc);

-- ---------------------------------------------------------- helpers
create or replace function public.community_profile_visible(p_author uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_author = p_viewer
    or exists (
      select 1 from public.profiles p
      where p.id = p_author and coalesce(p.is_profile_public, true)
    )
    or exists (
      select 1 from public.creator_follows f
      where f.follower_id = p_viewer
        and f.followee_id = p_author
        and f.status = 'accepted'
    );
$$;
revoke all on function public.community_profile_visible(uuid, uuid) from public, anon;
grant execute on function public.community_profile_visible(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------- community_posts
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  type text not null default 'showcase'
    check (type in ('showcase', 'workflow', 'resource', 'tutorial', 'tip', 'design', 'update')),
  title text not null check (char_length(title) between 1 and 120),
  body text check (body is null or char_length(body) <= 4000),
  category text check (category is null or char_length(category) <= 60),
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  visibility text not null default 'public'
    check (visibility in ('public', 'followers', 'private')),
  external_url text check (external_url is null or char_length(external_url) <= 500),
  workflow_config jsonb,
  like_count int not null default 0 check (like_count >= 0),
  bookmark_count int not null default 0 check (bookmark_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  check (
    (type = 'workflow' and workflow_config is not null)
    or (type <> 'workflow' and workflow_config is null)
  )
);
create index if not exists community_posts_feed_idx
  on public.community_posts (status, visibility, published_at desc);
create index if not exists community_posts_author_idx
  on public.community_posts (author_id, created_at desc);
create index if not exists community_posts_category_idx
  on public.community_posts (status, visibility, category, published_at desc);

create table if not exists public.community_likes (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id uuid not null references public.community_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists community_likes_post_idx
  on public.community_likes (post_id, created_at desc);

create table if not exists public.community_bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id uuid not null references public.community_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists community_bookmarks_user_idx
  on public.community_bookmarks (user_id, created_at desc);

create table if not exists public.community_post_assets (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts (id) on delete cascade,
  storage_path text not null unique,
  filename text not null check (char_length(filename) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  kind text not null default 'file' check (kind in ('image', 'file')),
  created_at timestamptz not null default now()
);
create index if not exists community_post_assets_post_idx
  on public.community_post_assets (post_id, created_at);

create table if not exists public.community_collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  description text check (description is null or char_length(description) <= 300),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists community_collections_owner_idx
  on public.community_collections (owner_id, created_at desc);

create table if not exists public.community_collection_items (
  collection_id uuid not null references public.community_collections (id) on delete cascade,
  post_id uuid not null references public.community_posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_id, post_id)
);

-- ---------------------------------------------------------- verification
create table if not exists public.creator_verification_requests (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  category text check (category is null or char_length(category) <= 60),
  reason text not null check (char_length(reason) between 1 and 1000),
  portfolio_url text check (portfolio_url is null or char_length(portfolio_url) <= 300),
  website_url text check (website_url is null or char_length(website_url) <= 300),
  social_links jsonb not null default '[]'::jsonb,
  ownership_statement text
    check (ownership_statement is null or char_length(ownership_statement) <= 1500),
  extra_info text
    check (extra_info is null or char_length(extra_info) <= 1500),
  status text not null default 'pending'
    check (status in ('pending', 'under_review', 'more_info_requested', 'approved', 'rejected', 'revoked', 'withdrawn')),
  decision_reason text
    check (decision_reason is null or char_length(decision_reason) <= 1000),
  requested_info_prompt text
    check (requested_info_prompt is null or char_length(requested_info_prompt) <= 1000),
  internal_note text
    check (internal_note is null or char_length(internal_note) <= 2000),
  reapply_after timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists creator_verification_requests_applicant_idx
  on public.creator_verification_requests (applicant_id, created_at desc);
create index if not exists creator_verification_requests_status_idx
  on public.creator_verification_requests (status, created_at desc);
-- One live application per applicant at a time.
create unique index if not exists creator_verification_one_live_idx
  on public.creator_verification_requests (applicant_id)
  where status in ('pending', 'under_review', 'more_info_requested');

create table if not exists public.creator_verification_evidence (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.creator_verification_requests (id) on delete cascade,
  kind text not null default 'link' check (kind in ('link', 'statement')),
  url text check (url is null or char_length(url) <= 300),
  note text check (note is null or char_length(note) <= 1000),
  submitted_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (kind = 'statement' or url is not null)
);
create index if not exists creator_verification_evidence_request_idx
  on public.creator_verification_evidence (request_id, created_at);

create table if not exists public.creator_verification_assessments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.creator_verification_requests (id) on delete cascade,
  recommendation text not null
    check (recommendation in ('recommend_approval', 'recommend_rejection', 'request_more_info', 'manual_review')),
  signals jsonb not null default '[]'::jsonb,
  concerns jsonb not null default '[]'::jsonb,
  missing_evidence jsonb not null default '[]'::jsonb,
  history_summary jsonb not null default '{}'::jsonb,
  explanation text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists creator_verification_assessments_request_idx
  on public.creator_verification_assessments (request_id, created_at desc);

create table if not exists public.creator_verification_badges (
  user_id uuid primary key references auth.users (id) on delete cascade,
  request_id uuid not null references public.creator_verification_requests (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'revoked')),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz not null default now(),
  revoked_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  revoke_reason text
    check (revoke_reason is null or char_length(revoke_reason) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.creator_verification_audit (
  id uuid primary key default gen_random_uuid(),
  request_id uuid references public.creator_verification_requests (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (char_length(action) between 1 and 60),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists creator_verification_audit_request_idx
  on public.creator_verification_audit (request_id, created_at);
-- Append-only for every non-service role.
revoke all on public.creator_verification_audit from public, anon, authenticated;

-- ---------------------------------------------------------- RLS
alter table public.creator_follows enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_post_assets enable row level security;
alter table public.community_likes enable row level security;
alter table public.community_bookmarks enable row level security;
alter table public.community_collections enable row level security;
alter table public.community_collection_items enable row level security;
alter table public.creator_verification_requests enable row level security;
alter table public.creator_verification_evidence enable row level security;
alter table public.creator_verification_assessments enable row level security;
alter table public.creator_verification_badges enable row level security;
alter table public.creator_verification_audit enable row level security;

-- Follows: each side sees the relationship row; only the follower
-- creates/deletes (unfollow/cancel), only the followee can respond
-- (update status). APIs re-check blocks/privacy/rate limits server-side.
drop policy if exists "creator follows select own" on public.creator_follows;
create policy "creator follows select own"
  on public.creator_follows for select to authenticated
  using (follower_id = auth.uid() or followee_id = auth.uid());
drop policy if exists "creator follows insert own" on public.creator_follows;
create policy "creator follows insert own"
  on public.creator_follows for insert to authenticated
  with check (follower_id = auth.uid() and follower_id <> followee_id);
drop policy if exists "creator follows update sides" on public.creator_follows;
create policy "creator follows update sides"
  on public.creator_follows for update to authenticated
  using (follower_id = auth.uid() or followee_id = auth.uid())
  with check (follower_id = auth.uid() or followee_id = auth.uid());
drop policy if exists "creator follows delete follower" on public.creator_follows;
create policy "creator follows delete follower"
  on public.creator_follows for delete to authenticated
  using (follower_id = auth.uid());

-- Posts: authors see their own (incl. drafts); everyone sees published
-- posts their relationship allows (public profiles' public posts,
-- followers-visibility for accepted followers, private always hidden).
drop policy if exists "community posts select readable" on public.community_posts;
create policy "community posts select readable"
  on public.community_posts for select to authenticated
  using (
    author_id = auth.uid()
    or (
      status = 'published'
      and public.community_profile_visible(author_id, auth.uid())
      and (
        visibility = 'public'
        or (
          visibility = 'followers'
          and exists (
            select 1 from public.creator_follows f
            where f.follower_id = auth.uid()
              and f.followee_id = community_posts.author_id
              and f.status = 'accepted'
          )
        )
      )
    )
  );
drop policy if exists "community posts insert own" on public.community_posts;
create policy "community posts insert own"
  on public.community_posts for insert to authenticated
  with check (author_id = auth.uid());
drop policy if exists "community posts update own" on public.community_posts;
create policy "community posts update own"
  on public.community_posts for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());
drop policy if exists "community posts delete own" on public.community_posts;
create policy "community posts delete own"
  on public.community_posts for delete to authenticated
  using (author_id = auth.uid());

-- Assets mirror their post's readability; writes are author-only.
drop policy if exists "community assets select readable" on public.community_post_assets;
create policy "community assets select readable"
  on public.community_post_assets for select to authenticated
  using (
    exists (
      select 1 from public.community_posts p
      where p.id = community_post_assets.post_id
        and (
          p.author_id = auth.uid()
          or (
            p.status = 'published'
            and public.community_profile_visible(p.author_id, auth.uid())
            and (
              p.visibility = 'public'
              or (
                p.visibility = 'followers'
                and exists (
                  select 1 from public.creator_follows f
                  where f.follower_id = auth.uid()
                    and f.followee_id = p.author_id
                    and f.status = 'accepted'
                )
              )
            )
          )
        )
    )
  );
drop policy if exists "community assets insert own" on public.community_post_assets;
create policy "community assets insert own"
  on public.community_post_assets for insert to authenticated
  with check (
    exists (
      select 1 from public.community_posts p
      where p.id = community_post_assets.post_id and p.author_id = auth.uid()
    )
  );
drop policy if exists "community assets delete own" on public.community_post_assets;
create policy "community assets delete own"
  on public.community_post_assets for delete to authenticated
  using (
    exists (
      select 1 from public.community_posts p
      where p.id = community_post_assets.post_id and p.author_id = auth.uid()
    )
  );

-- Likes are public actions (rows readable), own writes only.
drop policy if exists "community likes select" on public.community_likes;
create policy "community likes select"
  on public.community_likes for select to authenticated
  using (true);
drop policy if exists "community likes insert own" on public.community_likes;
create policy "community likes insert own"
  on public.community_likes for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "community likes delete own" on public.community_likes;
create policy "community likes delete own"
  on public.community_likes for delete to authenticated
  using (user_id = auth.uid());

-- Bookmarks are strictly private to the owner.
drop policy if exists "community bookmarks own" on public.community_bookmarks;
create policy "community bookmarks own"
  on public.community_bookmarks for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Collections: owner sees all; public collections are readable by all.
drop policy if exists "community collections select readable" on public.community_collections;
create policy "community collections select readable"
  on public.community_collections for select to authenticated
  using (owner_id = auth.uid() or is_public);
drop policy if exists "community collections write own" on public.community_collections;
create policy "community collections write own"
  on public.community_collections for insert to authenticated
  with check (owner_id = auth.uid());
drop policy if exists "community collections update own" on public.community_collections;
create policy "community collections update own"
  on public.community_collections for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
drop policy if exists "community collections delete own" on public.community_collections;
create policy "community collections delete own"
  on public.community_collections for delete to authenticated
  using (owner_id = auth.uid());

drop policy if exists "community collection items select readable" on public.community_collection_items;
create policy "community collection items select readable"
  on public.community_collection_items for select to authenticated
  using (
    exists (
      select 1 from public.community_collections c
      where c.id = community_collection_items.collection_id
        and (c.owner_id = auth.uid() or c.is_public)
    )
  );
drop policy if exists "community collection items write own" on public.community_collection_items;
create policy "community collection items write own"
  on public.community_collection_items for insert to authenticated
  with check (
    exists (
      select 1 from public.community_collections c
      where c.id = community_collection_items.collection_id and c.owner_id = auth.uid()
    )
  );
drop policy if exists "community collection items delete own" on public.community_collection_items;
create policy "community collection items delete own"
  on public.community_collection_items for delete to authenticated
  using (
    exists (
      select 1 from public.community_collections c
      where c.id = community_collection_items.collection_id and c.owner_id = auth.uid()
    )
  );

-- Verification tables intentionally have NO client policies: RLS is
-- enabled (deny-all for anon/authenticated) and access happens only
-- through API routes that verify the applicant or the Developer
-- server-side with the service role.

-- ---------------------------------------------------------- storage
-- Community assets live in their own PRIVATE bucket; bytes are served
-- only via short-lived signed URLs minted by APIs after visibility
-- checks. No authenticated storage policies exist for this bucket.
-- (`shared-files` and its policies are untouched.)
insert into storage.buckets (id, name, public)
values ('community-assets', 'community-assets', false)
on conflict (id) do nothing;
