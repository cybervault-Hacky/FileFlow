/* Feature-expansion checks: ZIP safety (traversal, bombs, CRC), EXIF
   parsing on synthetic JPEGs, editor geometry, target-size search,
   presets, image-mask geometry, and REAL pdf-lib page-editor
   round-trips. Pure logic only — no browser canvas involved. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = path.join(__dirname, "..", ".test-build-expansion");

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log("  PASS", name);
    });
}

const zipLib = require(path.join(B, "archive", "zip.js"));
const meta = require(path.join(B, "image", "metadata.js"));
const editor = require(path.join(B, "image", "editor.js"));
const target = require(path.join(B, "image", "target-compress.js"));
const mask = require(path.join(B, "image", "watermark-mask.js"));
const presets = require(path.join(B, "presets.js"));
const pageEditor = require(path.join(B, "pdf", "page-editor.js"));
const crc32 = zipLib.crc32;

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Minimal stored-method ZIP builder for hostile-archive fixtures. */
function buildManualZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = e.data ?? new Uint8Array(0);
    const crc = e.crcOverride !== undefined ? e.crcOverride : crc32(data) >>> 0;
    const uncomp = e.uncompOverride !== undefined ? e.uncompOverride : data.length;
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc >>> 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, uncomp, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    locals.push(local, data);
    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc >>> 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, uncomp, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    centrals.push(cen);
    offset += local.length + data.length;
  }
  const cdSize = centrals.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const c of [...locals, ...centrals, eocd]) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

/** Synthetic little-endian JPEG+EXIF with known tags. */
function buildJpegExif() {
  // TIFF layout: header(8) IFD0(count 3) ExifIFD(count 2) then string data.
  const make = enc.encode("TestCam\0"); // 8 bytes → stored via offset
  const dto = enc.encode("2026:01:02 03:04:05\0"); // 20 bytes → offset
  const ifd0At = 8;
  const ifd0Size = 2 + 3 * 12 + 4;
  const exifAt = ifd0At + ifd0Size;
  const exifSize = 2 + 2 * 12 + 4;
  const makeAt = exifAt + exifSize;
  const dtoAt = makeAt + make.length;
  const tiffLen = dtoAt + dto.length;
  const tiff = new Uint8Array(tiffLen);
  const v = new DataView(tiff.buffer);
  tiff[0] = 0x49; tiff[1] = 0x49;
  v.setUint16(2, 42, true);
  v.setUint32(4, ifd0At, true);
  v.setUint16(ifd0At, 3, true);
  // Make (0x010F, ASCII x8 @ makeAt)
  v.setUint16(ifd0At + 2, 0x010f, true); v.setUint16(ifd0At + 4, 2, true); v.setUint32(ifd0At + 6, 8, true); v.setUint32(ifd0At + 10, makeAt, true);
  // Orientation (0x0112, SHORT 6 inline)
  v.setUint16(ifd0At + 14, 0x0112, true); v.setUint16(ifd0At + 16, 3, true); v.setUint32(ifd0At + 18, 1, true); v.setUint16(ifd0At + 22, 6, true);
  // ExifIFD pointer (0x8769, LONG)
  v.setUint16(ifd0At + 26, 0x8769, true); v.setUint16(ifd0At + 28, 4, true); v.setUint32(ifd0At + 30, 1, true); v.setUint32(ifd0At + 34, exifAt, true);
  // Exif: DateTimeOriginal (0x9003 ASCII x20 @ dtoAt), PixelXDimension (0xA002 LONG 4000)
  v.setUint16(exifAt, 2, true);
  v.setUint16(exifAt + 2, 0x9003, true); v.setUint16(exifAt + 4, 2, true); v.setUint32(exifAt + 6, 20, true); v.setUint32(exifAt + 10, dtoAt, true);
  v.setUint16(exifAt + 14, 0xa002, true); v.setUint16(exifAt + 16, 4, true); v.setUint32(exifAt + 18, 1, true); v.setUint32(exifAt + 22, 4000, true);
  tiff.set(make, makeAt);
  tiff.set(dto, dtoAt);
  const app1Len = 2 + 6 + tiff.length;
  const jpg = new Uint8Array(2 + 4 + app1Len + 2);
  jpg[0] = 0xff; jpg[1] = 0xd8; jpg[2] = 0xff; jpg[3] = 0xe1;
  jpg[4] = (app1Len >> 8) & 0xff; jpg[5] = app1Len & 0xff;
  jpg.set(enc.encode("Exif\0\0"), 6);
  jpg.set(tiff, 12);
  jpg[jpg.length - 2] = 0xff; jpg[jpg.length - 1] = 0xd9;
  return jpg;
}

(async () => {
  await check("ZIP round-trip: create → parse central directory → extract identical bytes", () => {
    const progress = [];
    const bytes = zipLib.createZip(
      [
        { name: "hello.txt", data: enc.encode("hello world ".repeat(50)) },
        { name: "docs/report.txt", data: enc.encode("quarterly numbers") },
        { name: "hello.txt", data: enc.encode("duplicate name payload") },
      ],
      (p) => progress.push(p)
    );
    assert.ok(progress.length === 3 && progress[2].filesDone === 3 && progress[2].inputBytesDone === progress[2].totalInputBytes, "genuine progress counts");
    const entries = zipLib.parseCentralDirectory(bytes);
    assert.equal(entries.length, 3);
    assert.equal(entries[1].safeName, "docs/report.txt");
    assert.equal(entries[2].safeName, "hello (2).txt", "duplicate names deduped");
    const extracted = zipLib.extractZipEntries(bytes);
    assert.equal(extracted.length, 3);
    assert.equal(dec.decode(extracted[0].data), "hello world ".repeat(50));
    assert.equal(dec.decode(extracted[2].data), "duplicate name payload");
  });

  await check("ZIP safety: traversal blocked, bomb pre-check, CRC refusal, sanitizer", () => {
    assert.equal(zipLib.sanitizeEntryPath("../evil.txt"), null);
    assert.equal(zipLib.sanitizeEntryPath("a/../../evil"), null);
    assert.equal(zipLib.sanitizeEntryPath("/etc/passwd"), null);
    assert.equal(zipLib.sanitizeEntryPath("C:\\windows\\x"), null);
    assert.equal(zipLib.sanitizeEntryPath("a/./b//c.txt"), "a/b/c.txt");
    assert.equal(zipLib.sanitizeEntryPath("a\\b.txt"), "a/b.txt");

    const hostile = buildManualZip([
      { name: "../evil.txt", data: enc.encode("pwned") },
      { name: "good.txt", data: enc.encode("fine") },
    ]);
    const insp = zipLib.inspectZip(hostile);
    assert.ok(insp.blockedCount >= 1, "traversal entry flagged blocked");
    const got = zipLib.extractZipEntries(hostile);
    assert.deepEqual(got.map((g) => g.name), ["good.txt"], "traversal entry never extracted");

    const bomb = buildManualZip([{ name: "bomb.bin", data: new Uint8Array(10), uncompOverride: 300 * 1024 * 1024 }]);
    assert.throws(() => zipLib.inspectZip(bomb), /safety limit|zip bomb/i, "declared bomb rejected before inflation");

    const corrupt = buildManualZip([{ name: "x.txt", data: enc.encode("integrity matters"), crcOverride: 0xdeadbeef }]);
    assert.throws(() => zipLib.extractZipEntries(corrupt), /CRC/i, "CRC mismatch refused");
  });

  await check("EXIF parser reads synthetic JPEG tags and ignores non-JPEGs", () => {
    const exif = meta.parseJpegExif(buildJpegExif());
    assert.ok(exif, "EXIF found");
    assert.equal(exif.make, "TestCam");
    assert.equal(exif.orientation, 6);
    assert.equal(exif.dateTimeOriginal, "2026:01:02 03:04:05");
    assert.equal(exif.pixelWidth, 4000);
    assert.equal(exif.hasGps, false);
    assert.equal(meta.parseJpegExif(enc.encode("PNG-not-a-jpeg")), null);
    assert.equal(meta.parseJpegExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])), null);
  });

  await check("editor geometry: crop clamp, rotation swap, output size, ratio fit", () => {
    assert.deepEqual(editor.clampCrop({ x: -5, y: 999, w: 5000, h: 10 }, 100, 80), { x: 0, y: 70, w: 100, h: 10 });
    assert.deepEqual(editor.editedSize(100, 50, { crop: null, rotateSteps: 1 }), { w: 50, h: 100 });
    assert.deepEqual(editor.editedSize(100, 50, { crop: { x: 10, y: 10, w: 40, h: 20 }, rotateSteps: 2 }), { w: 40, h: 20 });
    const ops = { ...editor.DEFAULT_EDITOR_OPS, outW: 800, outH: 600 };
    assert.deepEqual(editor.editorOutputSize(100, 50, ops), { w: 800, h: 600 });
    assert.deepEqual(editor.fitSizeWithin(400, 200, 100, 100), { w: 100, h: 50 });
    assert.equal(editor.nextRotation(0, 1), 1);
    assert.equal(editor.nextRotation(0, -1), 3);
  });

  await check("target-size search: fits when possible, honest failure when impossible", async () => {
    const encode = async (q) => ({ size: Math.round(2000 + 18000 * q), quality: q });
    const fit = await target.compressToTargetSize(encode, 10000);
    assert.equal(fit.achieved, true);
    assert.ok(fit.result.size <= 10000, `size ${fit.result.size} within target`);
    assert.ok(fit.quality > 0.3, "keeps quality reasonably high");
    const impossible = await target.compressToTargetSize(encode, 1500);
    assert.equal(impossible.achieved, false);
    assert.equal(impossible.result.size, Math.round(2000 + 18000 * 0.02), "returns the smallest achievable, flagged");
    let calls = 0;
    const lossless = await target.compressToTargetSize(async () => { calls++; return { size: 9999 }; }, 5000, { lossless: true });
    assert.equal(calls, 1);
    assert.equal(lossless.achieved, false);
    await assert.rejects(() => target.compressToTargetSize(encode, 0), /positive target/i);
  });

  await check("presets: factual built-ins, validation, tier limits", () => {
    const yt = presets.BUILT_IN_PRESETS.find((p) => p.id === "yt-thumb");
    assert.deepEqual([yt.width, yt.height], [1280, 720]);
    const igStory = presets.BUILT_IN_PRESETS.find((p) => p.id === "ig-story");
    assert.deepEqual([igStory.width, igStory.height], [1080, 1920]);
    const ok = presets.validateCustomPreset({ name: "My size", width: 640, height: 480 });
    assert.equal(ok.name, "My size");
    assert.match(presets.validateCustomPreset({ name: " ", width: 640, height: 480 }), /name/i);
    assert.match(presets.validateCustomPreset({ name: "x", width: 999999, height: 10 }), /Width/i);
    assert.equal(presets.presetLimitForTier("free"), 3);
    assert.ok(presets.presetLimitForTier("pro") >= 9999);
    assert.ok(presets.presetLimitForTier("developer") >= 9999);
  });

  await check("image mask geometry: clamp + band-excise span rules", () => {
    assert.deepEqual(mask.clampMaskRect({ x: -10, y: 90, w: 500, h: 50 }, 100, 100), { x: 0, y: 50, w: 100, h: 50 });
    assert.deepEqual(mask.bandExciseSize(800, 600, { x: 0, y: 100, w: 800, h: 120 }), { w: 800, h: 480 });
    assert.deepEqual(mask.bandExciseSize(800, 600, { x: 200, y: 0, w: 150, h: 600 }), { w: 650, h: 600 });
    assert.equal(mask.bandExciseSize(800, 600, { x: 200, y: 200, w: 150, h: 150 }), null, "mid-image hole cannot be stitched");
  });

  await check("PDF page editor: reorder+rotate+duplicate verified with real pdf-lib", async () => {
    const { PDFDocument } = require("pdf-lib");
    const src = await PDFDocument.create();
    src.addPage([612, 792]); // p1 letter portrait
    src.addPage([420, 595]); // p2 A5
    src.addPage([612, 792]); // p3
    const srcBytes = await src.save();
    const file = new File([srcBytes], "doc.pdf", { type: "application/pdf" });

    const out = await pageEditor.buildEditedPdf(file, [
      { srcIndex: 1, rotateDeg: 0 },
      { srcIndex: 0, rotateDeg: 90 },
      { srcIndex: 0, rotateDeg: 0 },
    ]);
    assert.equal(out.pageCount, 3);
    const checkDoc = await PDFDocument.load(await out.blob.arrayBuffer());
    assert.equal(checkDoc.getPageCount(), 3);
    assert.equal(checkDoc.getPage(0).getSize().width, 420, "page 2 moved first");
    assert.equal(checkDoc.getPage(1).getRotation().angle, 90, "rotation applied");
    await assert.rejects(
      () => pageEditor.buildEditedPdf(file, [{ srcIndex: 9, rotateDeg: 0 }]),
      /doesn.t exist/i
    );
  });

  await check("PDF watermark + page numbers + metadata round-trips", async () => {
    const { PDFDocument } = require("pdf-lib");
    const src = await PDFDocument.create();
    src.addPage([612, 792]);
    src.addPage([612, 792]);
    const file = new File([await src.save()], "memo.pdf", { type: "application/pdf" });

    assert.equal(pageEditor.formatPageNumber("Page {n} of {total}", 2, 9), "Page 2 of 9");

    const wm = await pageEditor.applyTextWatermark(file, {
      text: "DRAFT", fontSize: 48, colorHex: "#245bff", opacity: 0.25, rotationDeg: 35, anchor: "center",
    });
    assert.equal(wm.pageCount, 2);
    assert.equal((await PDFDocument.load(await wm.blob.arrayBuffer())).getPageCount(), 2);

    const numbered = await pageEditor.applyPageNumbers(file, {
      template: "{n} / {total}", anchor: "bottom-center", fontSize: 11, colorHex: "#111318", startAt: 1,
    });
    assert.equal(numbered.pageCount, 2);

    const meta1 = await pageEditor.applyPdfMetadata(file, {
      title: "Quarterly memo", author: "Ops", keywords: ["q3", "finance"],
    });
    const snap = await pageEditor.readPdfMetadata(new File([await meta1.blob.arrayBuffer()], "m.pdf", { type: "application/pdf" }));
    assert.equal(snap.title, "Quarterly memo");
    assert.equal(snap.author, "Ops");
    assert.match(snap.keywords, /q3/);
    assert.equal(snap.pageCount, 2);
  });

  await check("registry + routing include the new tools; no fabricated-processing patterns", () => {
    const tools = read("lib/tools.ts");
    for (const slug of ["bulk-processor", "image-editor", "file-inspector", "zip-creator", "zip-extractor", "pdf-editor", "image-watermark"]) {
      assert.ok(tools.includes(`"${slug}"`), "registry has " + slug);
    }
    const ws = read("components/tools/ToolWorkspace.tsx");
    for (const needle of ["BulkWorkspace", "EditorWorkspace", "InspectorWorkspace", "ZipWorkspace", "PdfEditorWorkspace", "WatermarkWorkspace"]) {
      assert.ok(ws.includes(needle), "routing includes " + needle);
    }
    for (const rel of ["lib/archive/zip.ts", "lib/pdf/page-editor.ts", "lib/image/editor.ts", "lib/image/target-compress.ts", "lib/image/watermark-mask.ts"]) {
      assert.ok(!/Math\.random/.test(read(rel)), "no random/fake progress in " + rel);
    }
    const plan = read("docs/expansion-plan.md");
    assert.ok(plan.includes("NO AI") || plan.includes("no AI"), "plan doc states the no-AI rule");
  });

  console.log(`All ${passed} expansion checks passed.`);
})().catch((err) => {
  console.error("FAIL", err);
  process.exit(1);
});
