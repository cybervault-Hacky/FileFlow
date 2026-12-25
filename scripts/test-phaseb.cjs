/* Phase B checks: video geometry/mime selection, workflow validation +
   prediction, OCR helpers + a real Tesseract.js recognition smoke test,
   share policy/security, migration + wiring assertions. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = path.join(__dirname, "..", ".test-build-phaseb");

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log("  PASS", name);
    });
}

const video = require(path.join(B, "video", "video-watermark.js"));
const workflow = require(path.join(B, "workflows", "workflow.js"));
const ocr = require(path.join(B, "ocr", "ocr.js"));
const sharePolicy = require(path.join(B, "social", "share-policy.js"));
const shareSecurity = require(path.join(B, "social", "share-security.js"));

(async () => {
  await check("video region clamp + pixel mapping stay inside the frame", () => {
    assert.deepEqual(
      video.clampNormalizedRegion({ x: -0.5, y: 0.9, w: 2, h: 0.5 }),
      { x: 0, y: 0.5, w: 0.99, h: 0.5 }
    );
    assert.deepEqual(
      video.regionToPixels({ x: 0.72, y: 0.04, w: 0.24, h: 0.16 }, 1920, 1080),
      { x: 1382, y: 43, w: 461, h: 173 }
    );
    const edge = video.regionToPixels({ x: 0.99, y: 0.99, w: 0.5, h: 0.5 }, 100, 100);
    assert.ok(edge.x + edge.w <= 100 && edge.y + edge.h <= 100, "never overflows");
  });

  await check("video time window validation + progress are honest", () => {
    assert.equal(video.validateVideoTimeRange(0, 10, 20), null);
    assert.match(video.validateVideoTimeRange(5, 5, 20), /end must be after/);
    assert.match(video.validateVideoTimeRange(0, 21, 20), /past the end/);
    assert.match(video.validateVideoTimeRange(-1, 5, 20), /can’t start before/);
    assert.equal(video.isMaskActiveAt(7, 5, 10), true);
    assert.equal(video.isMaskActiveAt(11, 5, 10), false);
    assert.equal(video.videoRangeProgress(7.5, 5, 10), 0.5);
    assert.equal(video.videoRangeProgress(99, 5, 10), 1);
    assert.equal(video.videoRangeProgress(0, 5, 10), 0);
  });

  await check("video mime selection probes in order and filenames sanitize", () => {
    const supported = new Set(["video/webm;codecs=vp8,opus"]);
    assert.equal(video.chooseVideoMimeType((m) => supported.has(m)), "video/webm;codecs=vp8,opus");
    assert.equal(video.chooseVideoMimeType(() => false), "");
    assert.equal(video.extensionForVideoMime("video/mp4;codecs=avc1"), "mp4");
    assert.equal(video.extensionForVideoMime("video/webm"), "webm");
    assert.equal(video.buildVideoOutputFilename("My Clip (final).MOV", "mp4"), "My-Clip-final-masked.mp4");
    assert.equal(video.validateVideoFile(new File([new Uint8Array(3)], "notes.txt", { type: "text/plain" })).includes("doesn’t look"), true);
    assert.equal(video.validateVideoFile(new File([new Uint8Array(3)], "clip.mp4", { type: "video/mp4" })), null);
  });

  await check("workflow validation: shapes, ranges, tier step limits", () => {
    assert.deepEqual(workflow.validateWorkflowSteps([], "free").length >= 1, true);
    const resize = workflow.createWorkflowStep("resize");
    assert.equal(workflow.validateWorkflowSteps([resize], "free").length, 0);
    const badCrop = { ...workflow.createWorkflowStep("crop"), xPct: 80, wPct: 40 };
    assert.match(workflow.validateWorkflowSteps([badCrop], "pro")[0], /crop must fit/);
    const blankResize = { ...workflow.createWorkflowStep("resize"), width: null, height: null };
    assert.match(workflow.validateWorkflowSteps([blankResize], "pro")[0], /at least one/);
    const badRename = { ...workflow.createWorkflowStep("rename"), prefix: "a/b" };
    assert.match(workflow.validateWorkflowSteps([badRename], "pro")[0], /can’t contain/);
    const four = [0, 1, 2, 3].map(() => workflow.createWorkflowStep("convert"));
    assert.match(workflow.validateWorkflowSteps(four, "free").join(" "), /Free workflows allow up to 3 steps/);
    assert.equal(workflow.validateWorkflowSteps(four, "pro").length, 0);
    assert.equal(workflow.workflowLimitsForTier("free").maxSaved, 2);
    assert.ok(workflow.workflowLimitsForTier("developer").maxSaved >= 9999);
  });

  await check("workflow predicted sizes follow geometry; rename applies in order", () => {
    const rotate = { ...workflow.createWorkflowStep("rotate-flip"), rotateSteps: 1 };
    assert.deepEqual(workflow.predictStepSize(rotate, 800, 600), { width: 600, height: 800 });
    const crop = { ...workflow.createWorkflowStep("crop"), xPct: 10, yPct: 0, wPct: 50, hPct: 100 };
    assert.deepEqual(workflow.predictStepSize(crop, 800, 600), { width: 400, height: 600 });
    const resizeOne = { ...workflow.createWorkflowStep("resize"), width: 400, height: null };
    assert.deepEqual(workflow.predictStepSize(resizeOne, 800, 600), { width: 400, height: 300 });
    const chain = [crop, rotate, resizeOne];
    assert.deepEqual(workflow.predictWorkflowSize(chain, 800, 600), { width: 400, height: 267 });
    const renamed = workflow.applyRenameSteps("photo.jpg", [
      { ...workflow.createWorkflowStep("rename"), prefix: "web", suffix: "small" },
      workflow.createWorkflowStep("convert"),
    ]);
    assert.equal(renamed, "web-photo-small.jpg");
  });

  await check("workflow saved-shape validation accepts app output, rejects junk", () => {
    const ok = workflow.validateSavedWorkflow({
      id: "wf-1",
      name: "  Telegram pack  ",
      steps: [workflow.createWorkflowStep("convert")],
      packageZip: true,
      updatedAt: "2026-12-24T00:00:00.000Z",
    }, "pro");
    assert.equal(typeof ok, "object");
    assert.equal(ok.name, "Telegram pack");
    assert.match(workflow.validateSavedWorkflow({ name: "", steps: [] }, "pro"), /name/i);
    assert.match(workflow.validateSavedWorkflow({ name: "x", steps: [{ type: "teleport" }] }, "pro"), /Step 1/);
    assert.deepEqual(workflow.loadWorkflows("nobody"), []); // no window in Node → empty, never throws
  });

  await check("OCR helpers: validation, cleaning, formatting, summary", () => {
    assert.equal(ocr.validateOcrFile(new File([new Uint8Array(3)], "scan.pdf", { type: "application/pdf" })), null);
    assert.equal(ocr.validateOcrFile(new File([new Uint8Array(3)], "page.png", { type: "image/png" })), null);
    assert.match(ocr.validateOcrFile(new File([new Uint8Array(3)], "song.mp3", { type: "audio/mpeg" })), /PDF or an image/);
    assert.equal(ocr.cleanOcrText("line one  \r\n\r\n\r\nline two "), "line one\n\nline two");
    const pages = [
      { page: 1, text: "Hello world", confidence: 92, source: "ocr" },
      { page: 2, text: "Embedded text here", confidence: null, source: "embedded" },
      { page: 3, text: "", confidence: null, source: "blank" },
    ];
    const formatted = ocr.formatOcrPages(pages);
    assert.ok(formatted.includes("--- Page 1 ---\nHello world"));
    assert.ok(formatted.includes("(no readable text found"));
    const summary = ocr.summarizeOcrPages(pages);
    assert.deepEqual(
      [summary.pages, summary.ocrPages, summary.embeddedPages, summary.blankPages, summary.words, summary.avgConfidence],
      [3, 1, 1, 1, 5, 92]
    );
    assert.equal(ocr.buildOcrTextFilename("Invoice Scan.PDF"), "Invoice-Scan-ocr.txt");
  });

  await check("Tesseract.js real recognition smoke test (Node worker, local eng data)", async () => {
    const imgPath = path.join(root, "preview-screenshots", "redeem-regular.png");
    assert.ok(fs.existsSync(imgPath), "fixture screenshot exists");
    const { createWorker } = require("tesseract.js");
    const worker = await createWorker("eng", 1, {
      langPath: path.join(root, "node_modules", "@tesseract.js-data", "eng", "4.0.0_best_int"),
      cacheMethod: "none",
    });
    try {
      const { data } = await worker.recognize(imgPath);
      assert.ok(data.text.length > 40, "recognized some text");
      assert.ok(/redeem|password|account/i.test(data.text), "recognized expected words");
      assert.ok(data.confidence >= 50, `confidence sane (got ${data.confidence})`);
    } finally {
      await worker.terminate();
    }
  });

  await check("share policy: defaults, validation, effective status", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    const dflt = sharePolicy.parseShareControls({}, now);
    assert.equal(typeof dflt, "object");
    assert.equal(dflt.expiresAt, "2027-01-23T00:00:00.000Z");
    assert.equal(dflt.maxDownloads, null);
    assert.equal(dflt.password, null);
    const custom = sharePolicy.parseShareControls({ expiresInHours: 1, maxDownloads: 5, password: "secret1" }, now);
    assert.equal(custom.expiresAt, "2026-12-24T01:00:00.000Z");
    assert.equal(custom.maxDownloads, 5);
    assert.match(sharePolicy.parseShareControls({ expiresInHours: 3 }, now), /1 hour/);
    assert.match(sharePolicy.parseShareControls({ maxDownloads: 0 }, now), /between 1/);
    assert.match(sharePolicy.parseShareControls({ password: "short" }, now), /at least 6/);
    const base = { status: "active", expires_at: "2026-12-25T00:00:00.000Z", download_count: 1, max_downloads: 5 };
    assert.equal(sharePolicy.effectiveShareStatus(base, now), "active");
    assert.equal(sharePolicy.effectiveShareStatus({ ...base, download_count: 5 }, now), "limit_reached");
    assert.equal(sharePolicy.effectiveShareStatus({ ...base, expires_at: "2026-12-23T00:00:00.000Z" }, now), "expired");
    assert.equal(sharePolicy.effectiveShareStatus({ ...base, status: "revoked" }, now), "revoked");
    assert.equal(sharePolicy.effectiveShareStatus({ ...base, status: "uploading" }, now), "uploading");
    assert.equal(
      sharePolicy.effectiveShareStatus({ ...base, status: "uploading", expires_at: "2026-12-23T00:00:00.000Z" }, now),
      "expired"
    );
  });

  await check("password throttle: 5 failures lock for 15 minutes, then counter resets", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    let attempts = 0;
    for (let i = 1; i <= 4; i++) {
      const st = sharePolicy.nextPasswordFailureState(attempts, now);
      assert.equal(st.failedAttempts, i);
      assert.equal(st.lockedUntil, null);
      attempts = st.failedAttempts;
    }
    const fifth = sharePolicy.nextPasswordFailureState(attempts, now);
    assert.equal(fifth.failedAttempts, 0);
    assert.equal(fifth.lockedUntil, "2026-12-24T00:15:00.000Z");
    assert.equal(sharePolicy.passwordLockActive(fifth.lockedUntil, now), true);
    assert.equal(sharePolicy.passwordLockActive(fifth.lockedUntil, new Date("2026-12-24T00:16:00.000Z")), false);
    assert.equal(sharePolicy.passwordLockActive(null, now), false);
    assert.equal(sharePolicy.passwordRetryAfterMinutes(fifth.lockedUntil, now), 15);
    assert.equal(sharePolicy.passwordRetryAfterMinutes(fifth.lockedUntil, new Date("2026-12-24T00:10:30.000Z")), 5);
    assert.equal(sharePolicy.PASSWORD_MAX_FAILED_ATTEMPTS, 5);
    assert.equal(sharePolicy.PASSWORD_LOCK_MINUTES, 15);
    assert.equal(sharePolicy.nextPasswordFailureState("oops", now).failedAttempts, 1);
    assert.equal(sharePolicy.nextPasswordFailureState(-9, now).failedAttempts, 1);
  });

  await check("share password scrypt hash verifies and salts differ", async () => {
    const a = await shareSecurity.hashSharePassword("correct horse battery");
    const b = await shareSecurity.hashSharePassword("correct horse battery");
    assert.notEqual(a.salt, b.salt);
    assert.notEqual(a.hash, b.hash);
    assert.equal(await shareSecurity.verifySharePassword("correct horse battery", a.salt, a.hash), true);
    assert.equal(await shareSecurity.verifySharePassword("wrong password", a.salt, a.hash), false);
    assert.equal(await shareSecurity.verifySharePassword("x", "zz", "yy"), false);
  });

  await check("Phase B wiring: registry, routing, real engines, no fake progress", () => {
    const tools = read("lib/tools.ts");
    for (const slug of ["video-watermark", "pdf-ocr", "workflow-builder"]) {
      assert.ok(tools.includes(`"${slug}"`), "registry has " + slug);
    }
    const ws = read("components/tools/ToolWorkspace.tsx");
    for (const needle of ["VideoWorkspace", "OcrWorkspace", "WorkflowWorkspace"]) {
      assert.ok(ws.includes(needle), "routing includes " + needle);
    }
    const videoWs = read("components/tools/VideoWorkspace.tsx");
    assert.ok(videoWs.includes("captureStream") && videoWs.includes("MediaRecorder"), "real recorder pipeline");
    assert.ok(videoWs.includes("videoRangeProgress"), "progress derives from video.currentTime");
    assert.ok(!/setInterval/.test(videoWs), "no interval-simulated progress in video workspace");
    const ocrWs = read("components/tools/OcrWorkspace.tsx");
    assert.ok(ocrWs.includes("preparePdfPages") && ocrWs.includes("recognizePreparedPages"), "OCR uses pdf rasterize + tesseract");
    const ocrLib = read("lib/ocr/ocr.ts");
    assert.ok(ocrLib.includes('import("tesseract.js")'), "tesseract lazy import");
    assert.ok(ocrLib.includes('import("pdfjs-dist")'), "pdfjs lazy import");
    const wfWs = read("components/tools/WorkflowWorkspace.tsx");
    assert.ok(wfWs.includes("executeWorkflowOnFile"), "workflow executes via executor");
    const executor = read("lib/workflows/execute.ts");
    for (const needle of ["applyEditorOps", "convertImage", "compressImage", "resizeImage", "compressToTargetSize"]) {
      assert.ok(executor.includes(needle), "executor uses " + needle);
    }
    const dash = read("components/dashboard/DashboardHome.tsx");
    assert.ok(dash.includes('"video-watermark"') && dash.includes('"pdf-ocr"') && dash.includes('"workflow-builder"'), "dashboard icons complete");
    assert.ok(fs.existsSync(path.join(root, "public", "ocr", "eng.traineddata.gz")), "same-origin eng traineddata present");
    const trained = fs.statSync(path.join(root, "public", "ocr", "eng.traineddata.gz"));
    assert.ok(trained.size > 1_000_000, "traineddata is a real language file");
  });

  await check("sharing upgrade wiring: migration RPC, gated download, hashed upload, UI", () => {
    const mig = read("supabase/migrations/20261232000000_share_controls.sql");
    assert.ok(mig.includes("ff_consume_file_share_download"), "atomic consume RPC");
    assert.ok(mig.includes("password_hash") && mig.includes("max_downloads") && mig.includes("download_count"), "control columns");
    assert.ok(mig.includes("revoked_at"), "revoked_at column");
    assert.ok(/grant execute.*service_role/.test(mig), "RPC service-role only");
    assert.ok(mig.includes('drop policy if exists "shared-files read participants"'), "direct reads removed");
    const dl = read("app/api/shares/[id]/download/route.ts");
    assert.ok(dl.includes("ff_consume_file_share_download"), "download consumes via RPC");
    assert.ok(dl.includes("verifySharePassword"), "password verified server-side");
    assert.ok(dl.includes("createSignedUrl") && dl.includes("60"), "60s signed URLs retained");
    assert.ok(dl.includes("password_required"), "honest password_required code");
    const up = read("app/api/shares/upload/route.ts");
    assert.ok(up.includes("hashSharePassword") && up.includes("parseShareControls"), "upload hashes + validates controls");
    const list = read("app/api/shares/route.ts");
    assert.ok(list.includes("passwordProtected") && !list.includes("hash:"), "list exposes boolean only, never the hash");
    const thread = read("app/api/messages/[userId]/route.ts");
    assert.ok(thread.includes("password_protected") && thread.includes("effectiveShareStatus"), "thread metadata shares effective status");
    const client = read("lib/social/chatClient.ts");
    assert.ok(client.includes("requestShareDownload"), "client password-aware download helper");
    const chat = read("components/chat/ChatClient.tsx");
    assert.ok(chat.includes("SHARE_EXPIRY_OPTIONS") && chat.includes("Share controls"), "composer share controls");
    // QA-pass hardening (2026-12-25): password throttling, not_ready gate,
    // least-privilege storage policies, crypto storage paths, honest revoke.
    assert.ok(mig.includes("password_failed_attempts") && mig.includes("password_locked_until"), "throttle columns");
    assert.ok(mig.includes("not_ready") && mig.includes("r.status <> 'active'"), "RPC denies non-active shares");
    assert.ok(mig.includes('drop policy if exists "shared-files upload sender"'), "upload policy dropped");
    assert.ok(mig.includes('drop policy if exists "shared-files delete sender"'), "delete policy dropped");
    assert.ok(dl.includes("password_locked") && dl.includes("passwordLockActive") && dl.includes("nextPasswordFailureState"), "route throttles password attempts");
    assert.ok(!up.includes("Math.random") && up.includes("randomUUID"), "storage paths are crypto-random");
    const revoke = read("app/api/shares/[id]/revoke/route.ts");
    assert.ok(revoke.includes("revoke_failed"), "revoke never fakes success on DB failure");
    assert.ok(chat.includes('(attachment.status === "limit_reached" && !isSender)'), "sender preview allowed at recipient limit");
    const chatHome = read("components/chat/ChatHome.tsx");
    assert.ok(chatHome.includes("canDownload"), "Chat home mirrors sender-preview allowance");
  });

  console.log(`All ${passed} Phase B checks passed.`);
})().catch((err) => {
  console.error("FAIL", err);
  process.exit(1);
});
