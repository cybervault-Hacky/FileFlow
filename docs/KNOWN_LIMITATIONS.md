# FileFlow — Known System Boundaries & Technical Limitations

**Scope:** Factual technical capabilities, boundaries, and trade-offs.  
*In accordance with FileFlow's core honesty principle: never disguise a limitation as a bug or misrepresent browser processing boundaries.*

---

## 1. Browser-Native Processing & Memory Limits

1. **Client-Side RAM Ceiling:**
   - Because FileFlow operates 100% inside the browser to ensure zero cloud file leakage, processing massive files (e.g. video files >100 MB or 500-page PDF documents) is bound by the client device's available browser memory.
   - Files up to 50 MB process smoothly on modern desktop and mobile browsers; extreme files may trigger browser tab memory pressure.
2. **Background Tab Throttling:**
   - Browsers (Safari, Chrome, Edge) throttle Web Workers and Canvas animation frames when a tab is minimized or pushed to the background. Long batch jobs should remain in the active tab until completed.

---

## 2. PDF Content Stream Text Editing Boundaries

1. **Embedded Subset Fonts Without ToUnicode:**
   - PDF text editing relies on font CMap tables. PDFs produced by certain legacy print drivers with deeply stripped custom subset fonts lacking ToUnicode mapping cannot be decoded back to clean Unicode characters.
   - When a font cannot be safely encoded, the editor substitutes standard fallback typefaces (Helvetica, Times, Courier) or displays an honest advisory message rather than corrupting the file stream.
2. **Scanned PDF Documents:**
   - Image-only scanned PDFs have no text content streams to edit. The editor detects image-only pages and directs users to the PDF OCR engine (`/app/tools/pdf-ocr`).

---

## 3. FamPay & Consumer UPI Payment Limitations

1. **Absence of Public Merchant Webhooks:**
   - FamPay personal/P2P UPI accounts do not provide public merchant webhook APIs. Therefore, automated instant verification via webhook is not available for consumer QR payments.
   - Verification requires the Developer to review submitted UTR transaction numbers against their banking statement in the Developer Control Center (`/app/developer` -> Payments tab).
2. **Reconciliation Lag:**
   - While test mode activates immediately for testing with ₹1, live production P2P payments require manual developer approval unless an enterprise merchant gateway (e.g. Razorpay Route or Cashfree) with webhook signatures is enabled.

---

## 4. Local Device Storage for Saved Workflows

1. **Device-Bound Workflows:**
   - Saved visual workflows are persisted on the local client device using browser storage (`localStorage` / IndexedDB). They are not automatically synchronized between separate devices unless explicitly exported as JSON or published to the Community.
