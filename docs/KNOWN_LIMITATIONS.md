# FileFlow — Known Limitations & Architectural Boundaries

**Date:** December 2026  
**Status:** Documented architectural constraints and transparent boundaries.

---

## 1. Authentication & Session Enumeration
- **Supabase GoTrue JWT Tokens:** Client sessions operate via browser-managed JWTs stored in local client storage. The GoTrue user API does not expose arbitrary hardware device enumeration or multi-device IP fingerprints across disconnected devices.
- **Mitigation:** In accordance with FileFlow's zero-fabrication policy, fake device sessions are not generated. Users can globally revoke all active session tokens across all devices using the one-click session invalidation action (`POST /api/security/sessions`).

## 2. In-Browser Memory & File Size Boundaries
- **Client-Side Execution Limits:** File conversions, compressions, and PDF edits run in the user's browser memory (Canvas / WebAssembly / Web Workers).
- **Practical Limits:** Single files exceeding 100 MB may encounter browser tab memory pressure on mobile devices or low-RAM environments.
- **Privacy Tradeoff:** This constraint ensures 100% client-side privacy: zero files are ever transmitted to or retained on FileFlow servers.

## 3. Account Deletion Purge Window
- **14-Day Grace Period:** When a user requests account deletion, a 14-day recovery window is scheduled (`scheduled_purge_at`) allowing the user to cancel if requested in error.
- **Third-Party Subscriptions:** External payment gateway recurring subscriptions (Razorpay) must be cancelled with the payment provider to avoid automated credit card rebilling. FileFlow warns the user of this requirement upon deletion request.

## 4. Payment Test Mode vs Live Merchant Credentials
- **Test Mode Default:** Payment gateways default to test mode (`mode='test'`) unless live merchant credentials and business compliance verification are explicitly configured.
- **Integrity Rule:** QR submissions, UTR numbers, or screenshots never independently grant membership without authoritative gateway verification or authorized manual developer review.
