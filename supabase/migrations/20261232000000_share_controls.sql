-- Phase B sharing controls (additive, backward-compatible):
--   * sender-chosen expiry already existed (`expires_at`, default 30d)
--     but was never enforced on the download path — it is now.
--   * recipient download limits (`max_downloads` + `download_count`),
--     consumed atomically by ff_consume_file_share_download so parallel
--     requests can't race past the limit.
--   * optional share password: only a scrypt salt+hash are stored
--     (see lib/social/share-security.ts); plaintext never touches the DB.
--   * password attempts are throttled: 5 failures lock password entry
--     for 15 minutes (`password_failed_attempts`/`password_locked_until`,
--     enforced by the download route; helpers in share-policy.ts).
--   * QA pass (pre-application): the consume RPC now denies any
--     non-'active' status ('uploading' -> 'not_ready'), and all direct
--     authenticated storage policies on the bucket are dropped.
--   * `revoked_at` — the revoke route already writes it; this adds the
--     column it always expected.
--   * direct authenticated reads of the private bucket are removed:
--     bytes are served only via short-lived signed URLs minted by the
--     API after participant/expiry/password/limit checks.

alter table public.file_shares
  add column if not exists password_hash text,
  add column if not exists password_salt text,
  add column if not exists max_downloads int
    check (max_downloads is null or max_downloads > 0),
  add column if not exists download_count int not null default 0
    check (download_count >= 0),
  add column if not exists last_downloaded_at timestamptz,
  add column if not exists revoked_at timestamptz,
  add column if not exists password_failed_attempts int not null default 0
    check (password_failed_attempts >= 0),
  add column if not exists password_locked_until timestamptz;

comment on column public.file_shares.password_hash is 'scrypt hash (hex) of the optional share password — never plaintext.';
comment on column public.file_shares.password_salt is '32-hex-char random salt for password_hash.';
comment on column public.file_shares.max_downloads is 'Recipient download limit; null = unlimited until expiry.';
comment on column public.file_shares.download_count is 'Recipient downloads consumed via ff_consume_file_share_download.';
comment on column public.file_shares.password_failed_attempts is 'Consecutive failed password attempts (reset on success/lock).';
comment on column public.file_shares.password_locked_until is 'Password entry locked until this time after too many failures.';

create or replace function public.ff_consume_file_share_download(p_share_id uuid, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.file_shares;
  v_now timestamptz := now();
  v_allowed boolean := false;
  v_reason text := 'not_found';
  v_count int := 0;
begin
  select * into r from public.file_shares where id = p_share_id for update;
  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'not_found');
  end if;
  v_count := coalesce(r.download_count, 0);

  -- Non-participants learn nothing.
  if r.sender_id <> p_actor and r.recipient_id <> p_actor then
    return jsonb_build_object('allowed', false, 'reason', 'not_found');
  end if;

  if r.status = 'revoked' then
    v_reason := 'revoked';
  elsif r.status = 'expired' or r.expires_at <= v_now then
    update public.file_shares set status = 'expired'
      where id = r.id and status <> 'expired';
    v_reason := 'expired';
  elsif r.status <> 'active' then
    -- 'uploading' (or any unexpected status): never hand out bytes for a
    -- share that is not fully active.
    v_reason := 'not_ready';
  elsif r.recipient_id = p_actor
        and r.max_downloads is not null
        and v_count >= r.max_downloads then
    v_reason := 'download_limit_reached';
  else
    v_allowed := true;
    v_reason := 'ok';
    -- Only recipient downloads consume the limit; the sender previewing
    -- their own share does not burn the recipient's allowance.
    if r.recipient_id = p_actor then
      v_count := v_count + 1;
      update public.file_shares
        set download_count = v_count, last_downloaded_at = v_now
        where id = r.id;
    end if;
  end if;

  return jsonb_build_object(
    'allowed', v_allowed,
    'reason', v_reason,
    'download_count', v_count,
    'max_downloads', r.max_downloads,
    'expires_at', r.expires_at,
    'status', r.status
  );
end;
$$;

revoke all on function public.ff_consume_file_share_download(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ff_consume_file_share_download(uuid, uuid) to service_role;

-- Bytes only via API-minted signed URLs (service role bypasses RLS);
-- no direct authenticated storage access that could skip the checks.
-- The app never touches this bucket through the authenticated client
-- (upload/revoke go through the service role), so the vestigial
-- upload/delete policies — which expected 'uploading' rows the app no
-- longer creates — are dropped along with the read policy.
drop policy if exists "shared-files read participants" on storage.objects;
drop policy if exists "shared-files upload sender" on storage.objects;
drop policy if exists "shared-files delete sender" on storage.objects;
