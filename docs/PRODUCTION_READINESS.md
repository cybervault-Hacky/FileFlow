# FileFlow — Production Readiness & Deployment Guide

**Target Environment:** Vercel (Production) + Supabase (Production)  
**Branch:** `arena/c4fa8eb1-fileflow` (PR #10)

---

## 1. Overall Production Readiness Verdict

**Verdict:** **Conditionally Ready (Pending Database Migration)**

The application codebase has passed all automated test suites, TypeScript validation, and production Next.js compilation with zero errors. All P0 and P1 audit issues have been resolved.

Before enabling public QR payments in production, the pending SQL migration must be manually applied in the Supabase Dashboard SQL Editor because production migration tools are locked down per security protocols.

---

## 2. Environment Configuration Checklist

| Environment Variable | Target | Recommended Production Setting |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production & Preview | `https://dtcmuvqhkxvubsoihike.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production & Preview | Existing anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Production (Secret) | Configured in Vercel Project Settings |
| `NEXT_PUBLIC_APP_URL` | Production | `https://fileflow-vert.vercel.app` |
| `PAYMENT_TEST_MODE` | Production | `true` (enables ₹1 test pricing until merchant gateway live) |
| `LIVE_PAYMENT_ENABLED` | Production | `false` (until official Razorpay/UPI merchant keys active) |
| `PAYMENT_PROVIDER_WEBHOOK_SECRET` | Production (Secret) | Configured when merchant gateway is connected |

---

## 3. Database Migration Requirements

### Pending Migration: `supabase/migrations/20261234000000_qr_payment_system.sql`
- **Purpose:** Creates `payment_qr_config` (holds FamPay/UPI QR image and payment instructions) and `qr_payment_orders` (tracks user payment requests, UTR submissions, order expiration, and verification logs). Updates `admin_audit_logs` action check constraints.
- **Security Impact:** Enables strict Row Level Security (RLS) on both tables. Users can only view public QR configuration and their own orders. Only verified Developer accounts can mutate configuration or verify payments.
- **Backward Compatibility:** Completely backward-compatible. Does not drop or alter any existing tables (`payments`, `subscriptions`, `plan_entitlements`, `usage_records` remain untouched).
- **Rollback Strategy:** If needed, dropping `payment_qr_config` and `qr_payment_orders` safely restores previous schema without affecting existing subscription records.

---

## 4. Controlled Production Release Procedure

1. **Step 1: Merge PR #10**
   - Execute merge of PR #10 on GitHub once final audit review is approved.
2. **Step 2: Apply Migration in Supabase**
   - Open Supabase Project `dtcmuvqhkxvubsoihike` -> SQL Editor.
   - Paste and execute `supabase/migrations/20261234000000_qr_payment_system.sql`.
3. **Step 3: Configure Developer QR Image**
   - Log in as Developer (`meetspace16@gmail.com`).
   - Navigate to `/app/developer` -> **Payments** tab.
   - Upload the FamPay / UPI payment QR code (`/tmp/arena-coding-uploads/IMG_20261226_114316.jpg`).
   - Set Payment Mode to **Enabled (Test Mode)** with ₹1 test pricing.
4. **Step 4: End-to-End Smoke Test**
   - Complete a test ₹1 QR order with a test UTR.
   - Verify order appears in the Developer Control Center manual review queue.
   - Approve order and confirm user receives instant 30-day Pro membership.
