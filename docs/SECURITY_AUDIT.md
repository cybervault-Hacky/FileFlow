# FileFlow — Master Security & Vulnerability Audit

**Date:** December 2026  
**Scope:** Authentication, Authorization, Database RLS, Storage Buckets, Financial Integrity, and In-Browser Processing.

---

## 1. Executive Security Summary

The FileFlow codebase was audited for common web vulnerabilities (OWASP Top 10), unauthorized privilege escalation, data leakage, and financial bypass risks.

- **Critical Vulnerabilities (P0):** 0
- **High Security Risks (P1):** 0
- **Service Role Isolation:** 100% compliant (`SUPABASE_SERVICE_ROLE_KEY` is strictly confined to server-only runtime files: `lib/supabase/admin.ts` and `lib/payments/config.ts`).
- **Client Privilege Escalation:** Impossible. All role resolution (Developer tier, Pro entitlements, moderation bans) is performed server-side via Supabase service-role RPCs or verified email checks.

---

## 2. Authentication & Authorization Review

### 2.1 Identity & Session Management
- **Authentication Provider:** Supabase Auth (GoTrue).
- **Session Persistence:** Secure HTTP cookies with `sameSite: "lax"`, `path: "/"`, and `httpOnly` flags handled via `@supabase/ssr`.
- **Protected Routes:** Enforced in Next.js Edge Middleware (`middleware.ts`) and checked server-side in all private route handlers (`app/api/*`).
- **Post-Login Redirection:** `postLoginPath` strictly validates same-site relative paths (starting with `/`, rejecting protocol-relative `//` or external URLs to prevent open-redirect vulnerabilities).

### 2.2 Developer Tier & Privilege Escalation Guards
- **Developer Resolution:** `isDeveloperUser(admin, userId, userEmail)` verifies the identity server-side against the `developer_accounts` table and verified email `meetspace16@gmail.com`.
- **No Client Grants:** The `developer_accounts` table has RLS enabled with zero client policies (`DENY ALL` for anon/authenticated). Only Postgres triggers (`on_auth_user_created_sync_developer`) or service-role clients can inspect or modify it.
- **Client Role Tampering:** Client requests cannot pass `role="developer"` or manipulate tier headers; endpoints re-verify permissions on every mutation.

---

## 3. Database & Row Level Security (RLS) Audit

### 3.1 Table Security Matrix

| Table | RLS Status | Anon Access | User Access | Admin / Service Role |
|---|---|---|---|---|
| `profiles` | Enabled | None | SELECT public info; UPDATE own row only | Service role full |
| `file_history` | Enabled | None | SELECT / DELETE own rows (`user_id = auth.uid()`) | Service role full |
| `payments` | Enabled | None | SELECT own rows | Service role writes only |
| `subscriptions` | Enabled | None | SELECT own rows | Service role writes only |
| `plan_entitlements`| Enabled | None | SELECT own rows | Service role writes only |
| `developer_accounts`| Enabled | None | None (DENY ALL) | Service role only |
| `redeem_codes` | Enabled | None | Claim via atomic RPC only | Service role only |
| `admin_audit_logs`| Enabled | None | None (DENY ALL) | Service role only |
| `payment_qr_config`| Enabled | SELECT public config | SELECT public config | Developer service-role writes |
| `qr_payment_orders`| Enabled | None | SELECT own orders (`user_id = auth.uid()`) | Developer service-role verification |
| `community_posts` | Enabled | None | SELECT published; CRUD own drafts | Moderation service-role |
| `creator_verification_badges` | Enabled | SELECT active | SELECT active | Developer service-role only |

### 3.2 SQL Injection & RPC Safety
- Database queries use parameter-bound PostgREST queries (`.eq()`, `.ilike()`, `.in()`).
- Stored procedures (`claim_redeem_code`, `record_payment_audit`) use explicit parameter types and transactional row-locking (`FOR UPDATE`) to prevent race conditions during concurrent credit or code claims.

---

## 4. Payment & Financial Architecture Security

### 4.1 Tamper-Proof Pricing
- Order creation (`POST /api/payments/qr/order` and `POST /api/payments/checkout`) ignores client-submitted amounts.
- Plan amounts are bound strictly from `PAYMENT_PLANS[planId]` on the server. In test mode, ₹1 is applied; in standard mode, ₹799 / ₹7,999 is enforced.

### 4.2 Anti-Replay & UTR Verification
- `utr_number` has a `UNIQUE` constraint across active and completed orders in `qr_payment_orders`.
- Repeated submission of the same UTR reference fails with HTTP 409 Conflict (`duplicate_reference`).

### 4.3 Self-Approval Prevention
- Security constraint enforced in `POST /api/admin/payments/verify`:
  ```typescript
  if (order.user_id === user.id) {
    return NextResponse.json(
      { code: "self_approval_forbidden", message: "You cannot approve your own payment request." },
      { status: 403 }
    );
  }
  ```
  Developer accounts cannot verify their own payment orders.

### 4.4 Payment Proof & Banking Security
- QR scan, screenshot, or client-side UTR is **not** treated as automatic proof of payment.
- Orders remain in `submitted` state until the Developer performs manual bank reconciliation in the Developer Control Center or an authenticated merchant gateway sends a valid HMAC-signed webhook (`POST /api/payments/qr-webhook`).
- Consumer banking apps are never scraped or automated.

---

## 5. Storage Buckets & File Safety

### 5.1 Storage Buckets
- `shared-files`: Private bucket. Direct public access is disabled. Files are downloaded strictly via short-lived time-bound signed URLs (`createSignedUrl`) generated only after password/permission checks.
- `community-assets`: Private bucket for post attachments. Gated by post visibility checks.

### 5.2 Client-Side File Safety
- **ZIP Bombs:** `lib/archive/zip.ts` inspects uncompressed size headers before extraction and rejects archives exceeding 100 MB or decompression ratios over 50×.
- **Directory Traversal:** Archive filenames are normalized and stripped of `../` and absolute paths (`/`).
- **MIME Sniffing:** `lib/image/image-validation.ts` and `lib/pdf/pdf-validation.ts` verify magic bytes (e.g. `\x89PNG`, `\xFF\xD8\xFF`, `%PDF-`) rather than trusting file extensions.
- **No Cloud Ingestion:** Core file processing (conversion, compression, resizing, PDF text editing, OCR, video watermark) executes 100% inside the user's browser using Web Workers, Canvas, Web Crypto, and WebAssembly.
