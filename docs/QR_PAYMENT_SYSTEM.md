# FileFlow QR-Based Payment System

A complete, secure, end-to-end QR payment system for FileFlow subscriptions.

---

## 1. Executive Summary & Architecture

FileFlow provides a genuine, secure QR-based payment flow for membership subscriptions. The system rejects insecure assumptions: scanning a QR, clicking "I paid", uploading a screenshot, or entering a UTR does not automatically activate membership. Every activation requires verified confirmation against official merchant/banking transaction records.

### End-to-End Flow

```
User clicks "Upgrade to Pro"
    │
    ▼
Dedicated Payment Modal / Page (/app/checkout)
    │  - Plan summary (Pro Monthly / Pro Yearly)
    │  - Exact amount (₹1 in Test Mode, or Live price)
    │  - Configured QR Code (or clean setup placeholder)
    │  - Unique Order Reference (e.g. FF-ORD-20261226-XXXXXX)
    │  - Clear scanning & payment instructions
    ▼
User scans QR in any UPI App (GPay, PhonePe, Paytm, FamPay) & pays exact amount
    │
    ▼
User enters 12-digit UTR / Transaction Reference in Checkout & clicks "Submit Payment Details"
    │
    ├── Server validates UTR format (alphanumeric, 6–32 chars, anti-dummy checks)
    ├── Server enforces unique constraint (each transaction reference can only be used once)
    ├── Order transitions to "Submitted for Verification" / "Manual Review Required"
    ▼
Verification Pathways:
    ├── Path A (Official Merchant Gateway Webhook):
    │     Provider sends signed webhook to /api/payments/qr-webhook
    │     HMAC verified + exact amount matched ──▶ Automatic Instant Activation
    │
    └── Path B (FamPay / Consumer UPI Account):
          Order queued in Developer Control Center ("Manual Review Required")
          Developer verifies against official bank/merchant statement
          Developer clicks "Verify & Approve" ──▶ Atomic Pro Membership Activation
```

---

## 2. Payment Status System

The system implements 9 genuine, real-time database-backed states:

| Status | Code | Meaning |
|---|---|---|
| **Not Started** | `not_started` | Initial state before checkout starts |
| **Awaiting Payment** | `awaiting_payment` | Order generated with unique reference; awaiting transfer |
| **Submitted for Verification** | `submitted` | UTR entered by user, queued for verification |
| **Verifying** | `verifying` | Provider API / webhook check in progress |
| **Manual Review Required** | `manual_review` | Queued in Developer Control Center for bank statement reconciliation |
| **Successful** | `successful` | Verified by official merchant source; Pro membership active |
| **Failed** | `failed` | Rejected by admin with reason, or provider transaction failure |
| **Expired** | `expired` | Payment window elapsed (30 minutes) without payment |
| **Cancelled** | `cancelled` | Cancelled by user before payment submission |

No success animation or active subscription state is ever displayed until authentic confirmation is recorded on the server.

---

## 3. Temporary Pro Test Pricing — ₹1 INR

To allow full integration testing without moving production funds:

- **Pro Monthly Test Price:** ₹1 INR (displayed as `TEST PRICE — ₹1`).
- **Billing Duration:** 30 days (standard Pro period unchanged).
- **Test Mode Flag:** `PAYMENT_TEST_MODE=true` (env variable or toggleable in Developer Control Center).
- **Entitlement Separation:**
  - Test orders are tagged with `mode: 'test'`.
  - Subscriptions and plan entitlements are created with `mode: 'test'`.
  - Dashboard badges test entitlements as "TEST MODE".
  - Production payment records (`mode: 'live'`) and pricing catalogue ($8/month, $80/year) remain completely intact for restoration.

---

## 4. FamPay & Payment Provider Technical Analysis

### Technical Feasibility of Automatic Verification with FamPay

| Question | Technical Assessment |
|---|---|
| **Is automatic webhook verification supported by FamPay?** | **No.** FamPay is designed primarily as a teen/consumer UPI wallet on top of partner banking rails (IDFC FIRST Bank). It does **not** provide an open merchant aggregator platform, public developer APIs, or webhook endpoints for third-party websites to receive transaction callbacks. |
| **Can we scrape or inspect FamPay accounts automatically?** | **No.** Accessing consumer banking apps via scraping or reverse-engineered APIs violates banking regulations, provider terms of service, and user security. |
| **How does FileFlow handle FamPay QR payments securely?** | When users pay via a FamPay QR and submit their UTR: <br>1. The order status is placed in `manual_review` (Manual Review Required).<br>2. The Developer reviews the pending transaction inside the **Developer Control Center**.<br>3. The Developer cross-references the UTR, timestamp, and amount against their official FamPay or bank statement.<br>4. The Developer clicks **Verify & Approve** or **Reject** with a recorded reason.<br>5. Membership activates only after explicit approval. |
| **How to enable 100% automated instant activation?** | Migrate to an authorized commercial payment gateway (such as **Razorpay Payment Gateway**, **Cashfree**, or **PhonePe Payment Gateway**). These providers support automated merchant webhooks (`POST /api/payments/qr-webhook`) with cryptographic signature verification. |

---

## 5. Information Needed When Providing the QR

When supplying the final QR code:

1. **High-Resolution QR Image File:** Clean PNG or JPEG file (recommended 600×600 px or higher).
2. **Account Display Label:** Merchant or business display name to show above the QR (e.g., `FileFlow Technologies` or `FileFlow Subscription`).
3. **UPI ID / VPA:** The underlying Virtual Payment Address (e.g., `merchant@upi` or `user@fampay`).
4. **Account Classification:**
   - *Consumer VPA:* Operates via Developer Control Center manual verification.
   - *Commercial Merchant Gateway:* Provide Merchant Webhook Secret and Gateway credentials for zero-touch automatic verification.
5. **Supported Apps Notice:** List of tested UPI apps (Google Pay, PhonePe, Paytm, FamPay, Cred, BHIM).

---

## 6. Developer Control Center — Payments Section

Located at `/app/developer` (accessible exclusively to server-verified Developer accounts):

### Developer Capabilities:
- **QR Code Configuration:**
  - Upload or replace the payment QR image (MIME-checked, max 5MB).
  - Preview the currently configured QR code (or view the clean unconfigured placeholder).
  - Enable or disable QR payments platform-wide.
  - Set availability status (`active`, `maintenance`, `disabled`).
  - Toggle Test Mode (`PAYMENT_TEST_MODE`) and configure test price (₹1).
  - Set custom payment instructions and account display label.
- **Transactions & Verification Queue:**
  - View all transactions with status filters: *All, Pending Review, Verified, Failed, Expired*.
  - Search by Order ID, user email, or UTR.
  - **Verify & Approve:** Confirms receipt from merchant statement and activates Pro membership.
  - **Reject with Reason:** Rejects invalid or unpaid submissions; user receives in-app notification.
- **Security Protections:**
  - **Non-Self-Approval Rule:** Developers are strictly blocked from approving their own payment orders.
  - **Append-Only Audit Logs:** Every verification, rejection, and configuration change is logged to `admin_audit_logs`.
  - **Zero Browser Secrets:** Service role keys and secrets are never bundled into client code.

---

## 7. Legal and Regulatory Compliance

- **Commercial Merchant Collection:** Subscriptions collected from the public must comply with applicable Reserve Bank of India (RBI) guidelines and merchant aggregator policies.
- **KYC & Account Ownership:** The payment collection account must have completed full KYC.
- **Age of Majority & Guardian Authorization:** For neo-bank or teen accounts (such as FamPay), the account holder or their legal guardian must be aware of and authorize subscription collections for commercial software services.

---

## 8. Verification & Testing Summary

Run the automated test suite:

```bash
npm run test:qr-payments
```

Checks:
- Missing QR configuration placeholder
- QR upload and replacement
- Disabled & maintenance modes
- ₹1 test pricing & `PAYMENT_TEST_MODE`
- Invalid UTR validation & dummy rejection
- Duplicate UTR protection (anti-replay)
- Amount and plan validation
- Failed payment handling & rejection reasons
- Expired request auto-handling
- Genuine membership activation (30-day Pro)
- Duplicate webhook idempotency
- Membership renewal extension from active period end
- Unlimited Developer account preservation
- Server-side Developer authentication checks
- Self-approval prohibition
- Test vs live environment separation
- Database migration lockdown & RLS policies
