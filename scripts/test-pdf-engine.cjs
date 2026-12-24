/* Phase 3 PDF engine verification. Run: npm run test:pdf
 * Compiles lib/pdf to .test-build-pdf (CommonJS), then exercises the real
 * engine against generated fixtures. */
const assert = require("node:assert");
const path = require("node:path");
const { PDFDocument, PDFName } = require("pdf-lib");
const build = path.join(__dirname, "..", ".test-build-pdf");
const ranges = require(path.join(build, "page-ranges.js"));
const validation = require(path.join(build, "pdf-validation.js"));
const merger = require(path.join(build, "pdf-merger.js"));
const splitter = require(path.join(build, "pdf-splitter.js"));
const dl = require(path.join(build, "pdf-download.js"));

const fileOf = (name, bytes) => new File([bytes], name, { type: "application/pdf" });

async function makePdf(sizes) {
  const doc = await PDFDocument.create();
  for (const [w, h] of sizes) doc.addPage([w, h]);
  return doc.save();
}
async function makeEncryptedPdf() {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const dict = doc.context.obj({ Filter: "Standard", V: 1, R: 2, O: "x", U: "y", P: -4 });
  doc.context.trailerInfo["Encrypt"] = doc.context.register(dict);
  return doc.save();
}
async function pageSizes(bytes) {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => { const s = p.getSize(); return [Math.round(s.width), Math.round(s.height)]; });
}
const blobBytes = async (blob) => new Uint8Array(await blob.arrayBuffer());

(async () => {
  let passed = 0;
  const t = async (name, fn) => { await fn(); passed++; console.log("  ok -", name); };

  /* ---- parser ---- */
  await t("parser: 1-3", async () => {
    const r = ranges.parsePageRanges("1-3", 10);
    assert.equal(r.ok, true); assert.deepEqual(r.pages, [1, 2, 3]);
  });
  await t("parser: 1,3,5 and spaces", async () => {
    const r = ranges.parsePageRanges(" 1, 3 ,5 ", 10);
    assert.deepEqual(r.pages, [1, 3, 5]);
  });
  await t("parser: 2-5,8,10-12 preserves order", async () => {
    const r = ranges.parsePageRanges("2-5,8,10-12", 20);
    assert.deepEqual(r.pages, [2, 3, 4, 5, 8, 10, 11, 12]);
    assert.deepEqual(r.ranges, [[2, 5], [8, 8], [10, 12]]);
  });
  await t("parser rejects empty / garbage / dangling tokens", async () => {
    assert.equal(ranges.parsePageRanges("", 5).ok, false);
    assert.match(ranges.parsePageRanges("a", 5).error, /page number or range/);
    assert.match(ranges.parsePageRanges("1-", 5).error, /page number or range/);
    assert.match(ranges.parsePageRanges("1,,2", 5).error, /commas/);
    assert.match(ranges.parsePageRanges("-3", 5).error, /page number or range/);
  });
  await t("parser rejects 0, reversed, duplicates, out-of-range", async () => {
    assert.match(ranges.parsePageRanges("0", 5).error, /start at 1/);
    assert.match(ranges.parsePageRanges("4-2", 9).error, /backwards/);
    assert.match(ranges.parsePageRanges("1,2,2", 9).error, /more than once/);
    assert.match(ranges.parsePageRanges("1-3,2", 9).error, /more than once/);
    assert.match(ranges.parsePageRanges("1-99", 5).error, /doesn\u2019t exist/);
    assert.match(ranges.parsePageRanges("6", 5).error, /doesn\u2019t exist/);
  });

  /* ---- validation ---- */
  const onePage = await makePdf([[612, 792]]);
  await t("validation: header sniff accepts real PDF, rejects renamed text", async () => {
    assert.equal(await validation.hasPdfHeader(fileOf("a.pdf", onePage)), true);
    assert.equal(await validation.hasPdfHeader(fileOf("a.pdf", Buffer.from("hello"))), false);
    // header late within first 1024 bytes still counts
    const padded = Buffer.concat([Buffer.alloc(500, 32), Buffer.from(onePage)]);
    assert.equal(await validation.hasPdfHeader(fileOf("a.pdf", padded)), true);
  });
  await t("validation: valid PDF ok with page count + first-page size", async () => {
    const three = await makePdf([[612, 792], [595, 842], [300, 400]]);
    const info = await validation.getPdfInfo(fileOf("doc.pdf", three));
    assert.equal(info.pageCount, 3);
    assert.equal(info.firstPageWidth, 612); assert.equal(info.firstPageHeight, 792);
  });
  await t("validation: corrupt header-valid PDF rejected friendly", async () => {
    const broken = Buffer.from("%PDF-1.7 garbage garbage garbage");
    const r = await validation.validatePdfFile(fileOf("broken.pdf", broken));
    assert.equal(r.ok, false); assert.match(r.error, /password-protected|couldn\u2019t be read/);
  });
  await t("validation: empty + oversized rejected", async () => {
    assert.match((await validation.validatePdfFile(fileOf("e.pdf", new Uint8Array(0)))).error, /is empty/);
    const big = new Uint8Array(validation.MAX_PDF_SIZE_BYTES + 1); big.set(Buffer.from("%PDF-1.7"));
    assert.match((await validation.validatePdfFile(fileOf("big.pdf", big))).error, /limit is 50 MB/);
  });
  await t("validation: encrypted PDF rejected with password message", async () => {
    const enc = await makeEncryptedPdf();
    const r = await validation.validatePdfFile(fileOf("locked.pdf", enc));
    assert.equal(r.ok, false); assert.match(r.error, /password-protected/);
  });

  /* ---- merger ---- */
  const docA = await makePdf([[612, 792], [842, 595]]);           // portrait then landscape
  const docB = await makePdf([[300, 300], [400, 400], [500, 500]]);
  await t("merge: A(2p)+B(3p) preserves order/dimensions, 5 pages, valid header", async () => {
    const out = await merger.mergePdfs([fileOf("a.pdf", docA), fileOf("b.pdf", docB)]);
    assert.equal(out.pageCount, 5);
    assert.equal(out.filename, "merged-document.pdf");
    assert.equal(out.blob.type, "application/pdf");
    const bytes = await blobBytes(out.blob);
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
    assert.deepEqual(await pageSizes(bytes), [[612, 792], [842, 595], [300, 300], [400, 400], [500, 500]]);
  });
  await t("merge: reordered B+A reflects new order", async () => {
    const out = await merger.mergePdfs([fileOf("b.pdf", docB), fileOf("a.pdf", docA)]);
    assert.deepEqual(await pageSizes(await blobBytes(out.blob)), [[300, 300], [400, 400], [500, 500], [612, 792], [842, 595]]);
  });
  await t("merge: single PDF works; corrupt member fails whole merge", async () => {
    const single = await merger.mergePdfs([fileOf("a.pdf", docA)]);
    assert.equal(single.pageCount, 2);
    await assert.rejects(() => merger.mergePdfs([fileOf("a.pdf", docA), fileOf("x.pdf", Buffer.from("%PDF-1.7 junk"))]),
      /password-protected|couldn\u2019t be read/);
  });

  /* ---- splitter ---- */
  await t("extract: single page 2 of 3 (distinct size proves identity)", async () => {
    const out = await splitter.extractPages(fileOf("d.pdf", docB), [2], [[2, 2]]);
    assert.equal(out.pageCount, 1);
    assert.deepEqual(await pageSizes(await blobBytes(out.blob)), [[400, 400]]);
    assert.equal(out.filename, "d-pages-2.pdf");
  });
  await t("extract: requested order preserved (3,1)", async () => {
    const out = await splitter.extractPages(fileOf("d.pdf", docB), [3, 1], [[3, 3], [1, 1]]);
    assert.deepEqual(await pageSizes(await blobBytes(out.blob)), [[500, 500], [300, 300]]);
  });
  await t("extract: range filename + separate page PDFs", async () => {
    const many = await makePdf(Array.from({ length: 12 }, (_, i) => [100 + i * 10, 200]));
    const parsed = ranges.parsePageRanges("2-5,8,10-12", 12);
    const one = await splitter.extractPages(fileOf("My Report.pdf", many), parsed.pages, parsed.ranges);
    assert.equal(one.pageCount, 8);
    assert.equal(one.filename, "My-Report-pages-2-5_8_10-12.pdf");
    const separate = await splitter.extractSeparatePdfs(fileOf("My Report.pdf", many), [3, 1]);
    assert.equal(separate.length, 2);
    assert.deepEqual(await pageSizes(await blobBytes(separate[0].blob)), [[120, 200]]);
    assert.deepEqual(await pageSizes(await blobBytes(separate[1].blob)), [[100, 200]]);
    assert.equal(separate[0].filename, "My-Report-page-3.pdf");
  });
  await t("extract: out-of-range pages rejected by engine too", async () => {
    await assert.rejects(() => splitter.extractPages(fileOf("d.pdf", docB), [99], [[99, 99]]), /doesn\u2019t exist/);
  });
  await t("filenames sanitized", async () => {
    assert.equal(dl.sanitizeStem("Q3 report (final).PDF"), "Q3-report-final");
    assert.equal(dl.buildMergedFilename(), "merged-document.pdf");
  });

  console.log(`\nAll ${passed} PDF engine checks passed.`);
})().catch((e) => { console.error("FAILED:", e); process.exit(1); });
