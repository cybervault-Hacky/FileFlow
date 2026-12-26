# FileFlow — Migration & Deployment Checklist

**Date:** December 2026  
**Scope:** Chronological checklist and dependency analysis of all 18 database migrations for production rollout.  
**Rule:** Zero automatic production migration execution. All migrations must be applied manually via Supabase CLI or SQL Editor by authorized operations personnel.

---

## 1. Migration Sequence & Dependencies

| Step | Migration File | Description | Impacted Tables / Policies | Safe to Re-run (Idempotent)? |
|---|---|---|---|:---:|
| 1 | `20261224000000_fileflow_accounts_history.sql` | Core profiles and file processing history | `profiles`, `file_history` (RLS enabled) | Yes (`IF NOT EXISTS`) |
| 2 | `20261225000000_payments_subscriptions_usage.sql` | Plan entitlements, payments, subscriptions, and daily usage | `plan_entitlements`, `payments`, `subscriptions`, `usage_records` | Yes |
| 3 | `20261226000000_credits_referrals_social.sql` | Credits ledger, referrals, friends, chat, and private shares | `credit_daily_allocations`, `processing_reservations`, `credit_ledger`, `referrals`, `friendships`, `blocks`, `user_presence`, `conversations`, `file_shares`, `messages`, `notifications`, `moderation_reports` | Yes |
| 4 | `20261227000000_developer_accounts.sql` | Developer accounts registration and server role bypass | `developer_accounts` (`DENY ALL` client RLS) | Yes |
| 5 | `20261228000000_redeem_codes.sql` | Promotional codes and credit redemptions | `redeem_codes`, `redeem_code_redemptions` | Yes |
| 6 | `20261229000000_developer_control_center.sql` | Developer control center grants, bans, and audit logs | `admin_membership_grants`, `account_restrictions`, `admin_audit_logs` | Yes |
| 7 | `20261230000000_redeem_code_pro_reward.sql` | Extended redeem code rewards (Pro trial activations) | Updates `redeem_codes` schema | Yes |
| 8 | `20261231000000_admin_analytics_range.sql` | Date-range filtering for admin analytics | Administrative query helper functions | Yes |
| 9 | `20261232000000_share_controls.sql` | Password protection and download limits on shares | Extends `file_shares` with security columns | Yes |
| 10 | `20261233000000_community_verified_creators.sql` | Creator community, posts, collections, and verification | `creator_follows`, `community_posts`, `community_post_assets`, `community_likes`, `community_bookmarks`, `community_collections`, `community_collection_items`, `creator_verification_*` | Yes |
| 11 | `20261234000000_qr_payment_system.sql` | Common UPI QR payment system, order ledger, and verification | `payment_qr_config`, `qr_payment_orders` | Yes |
| 12 | `20261235000000_custom_avatar_uploads.sql` | Custom avatar storage bucket and owner-only RLS policies | `avatars` bucket storage policies | Yes |
| 13 | `20261236000000_professional_upgrade_part1.sql` | Profile covers, frames, and social URLs | Extends `profiles` and `user_presence` | Yes |
| 14 | `20261237000000_professional_upgrade_part2.sql` | Granular notification preferences and universal bookmarks | `notification_preferences`, `user_bookmarks` | Yes |
| 15 | `20261238000000_professional_upgrade_part3.sql` | Share analytics events (views, downloads, attempts) | `share_analytics_events`, extends `community_collections` | Yes |
| 16 | `20261239000000_professional_upgrade_part4.sql` | Dashboard layouts, pinned tools, sections, and shortcuts | `user_dashboard_layouts`, `user_pinned_tools`, `user_workspace_sections`, `user_shortcut_preferences` | Yes |
| 17 | `20261240000000_professional_upgrade_part5.sql` | Smart onboarding checklist state & exploration tracking | `user_onboarding_preferences` (RLS `user_id = auth.uid()`) | Yes |
| 18 | `20261241000000_professional_upgrade_part6.sql` | Account deletion request ledger & security audit log | `account_deletion_requests`, `security_audit_events` | Yes |

---

## 2. Pre-Deployment Verification

Before applying migrations in production:
1. Ensure full snapshot backup of existing Supabase production database.
2. Confirm Supabase project connection string and `SUPABASE_SERVICE_ROLE_KEY`.
3. Apply migrations strictly in numerical order from `20261224000000` to `20261241000000`.
4. Run `supabase db push` or execute through the Supabase Dashboard SQL Editor in sequential blocks.
5. Confirm Row Level Security is active on all new tables:
   ```sql
   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
   ```

---

## 3. Rollback & Disaster Recovery Strategy

- Every migration utilizes non-destructive additive DDL (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).
- Existing user data in `profiles`, `file_history`, and `payments` is never truncated or dropped.
- In the unlikely event of migration rollback:
  - Drop newly created tables in reverse dependency order (Step 18 down to Step 1).
  - Foreign key constraints use `ON DELETE CASCADE` referencing `auth.users(id)`, preventing orphan records.
