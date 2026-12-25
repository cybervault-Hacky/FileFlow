/* Phase 2 engine verification (logic-level; Canvas encode paths need a browser).
 * Run: npm run test:image  (compiles lib/image to .test-build, then runs this) */
const assert = require("node:assert");
const path = require("node:path");
const build = path.join(__dirname, "..", ".test-build");
const validation = require(path.join(build, "image-validation.js"));
const download = require(path.join(build, "image-download.js"));
const processor = require(path.join(build, "image-processor.js"));

const file = (name, bytes) => new File([bytes], name);

(async () => {
  let passed = 0;
  const t = async (name, fn) => { await fn(); passed++; console.log("  ok -", name); };

  const PNG_HEAD = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const JPG_HEAD = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const GIF_HEAD = Uint8Array.from([...Buffer.from("GIF89a"), 1, 2]);
  const BMP_HEAD = Uint8Array.from([...Buffer.from("BM"), 1, 2, 3]);
  const WEBP_HEAD = Uint8Array.from([...Buffer.from("RIFF"), 9, 9, 9, 9, ...Buffer.from("WEBP")]);
  const AVIF_HEAD = Uint8Array.from([0, 0, 0, 0, ...Buffer.from("ftyp"), ...Buffer.from("avif")]);

  await t("sniffs PNG by magic bytes (not filename)", async () => {
    assert.equal(await validation.sniffImageMime(file("photo.jpg", PNG_HEAD)), "image/png");
  });
  await t("sniffs JPEG / GIF / BMP / WEBP / AVIF", async () => {
    assert.equal(await validation.sniffImageMime(file("a.bin", JPG_HEAD)), "image/jpeg");
    assert.equal(await validation.sniffImageMime(file("a.bin", GIF_HEAD)), "image/gif");
    assert.equal(await validation.sniffImageMime(file("a.bin", BMP_HEAD)), "image/bmp");
    assert.equal(await validation.sniffImageMime(file("a.bin", WEBP_HEAD)), "image/webp");
    assert.equal(await validation.sniffImageMime(file("a.bin", AVIF_HEAD)), "image/avif");
  });
  await t("rejects text renamed to .png", async () => {
    const r = await validation.validateImageFile(file("evil.png", Buffer.from("hello world")), { decode: false });
    assert.equal(r.ok, false); assert.match(r.error, /isn\u2019t a supported image/);
  });
  await t("rejects empty file", async () => {
    const r = await validation.validateImageFile(file("empty.jpg", new Uint8Array(0)), { decode: false });
    assert.equal(r.ok, false); assert.match(r.error, /is empty/);
  });
  await t("rejects file over 25 MB", async () => {
    const big = new Uint8Array(validation.MAX_FILE_SIZE_BYTES + 1); big.set(PNG_HEAD);
    const r = await validation.validateImageFile(file("huge.png", big), { decode: false });
    assert.equal(r.ok, false); assert.match(r.error, /limit is 25 MB/);
  });
  await t("accepts valid header under size limit (decode skipped)", async () => {
    const r = await validation.validateImageFile(file("ok.png", PNG_HEAD), { decode: false });
    assert.equal(r.ok, true); assert.equal(r.mime, "image/png");
  });
  await t("output dimension guards", async () => {
    assert.match(validation.validateOutputDimensions(0, 100), /at least 1px/);
    assert.match(validation.validateOutputDimensions(-5, 100), /at least 1px/);
    assert.match(validation.validateOutputDimensions(9000, 10), /Maximum output dimension/);
    assert.match(validation.validateOutputDimensions(8000, 8000), /too large/);
    assert.equal(validation.validateOutputDimensions(1920, 1080), null);
    assert.equal(validation.validateOutputDimensions(1, 1), null);
  });
  await t("output filenames", async () => {
    assert.equal(download.buildOutputFilename("my photo (1).HEIC", "converted", "jpg"), "my-photo-1-converted.jpg");
    assert.equal(download.buildOutputFilename("x.png", "compressed", "webp"), "x-compressed.webp");
    assert.equal(download.buildOutputFilename("\u2026.png", "resized", "png"), "image-resized.png");
    assert.equal(download.extensionForMime("image/jpeg"), "jpg");
    assert.equal(download.FORMAT_MIME.webp, "image/webp");
  });
  await t("size math", async () => {
    assert.equal(processor.sizeChangePercent(1000, 400), 60);
    assert.equal(processor.sizeChangePercent(400, 1000), -150);
    assert.equal(processor.sizeChangePercent(0, 100), 0);
    assert.deepEqual(processor.fitWithin(4000, 3000, 1000, 1000), { width: 1000, height: 750 });
    assert.equal(processor.clampQuality(2), 1);
    assert.equal(processor.clampQuality(0), 0.05);
    assert.equal(processor.clampQuality(undefined), 0.92);
  });
  console.log(`\nAll ${passed} engine checks passed.`);
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
