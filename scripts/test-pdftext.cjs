/* PDF text-edit checks: genuine content-stream rewriting verified by
   re-parsing (old text must be GONE from the stream, new text present,
   structure intact) on real pdf-lib-generated documents. Plus tokenizer,
   CMap, walker-ground-truth (vs pdf.js probe), and alignment units. */
const assert = require("assert");
const path = require("path");

const B = path.join(__dirname, "..", ".test-build-pdftext");
const cs = require(path.join(B, "content-stream.js"));
const te = require(path.join(B, "text-edit.js"));
const { PDFDocument, StandardFonts, PDFName, rgb } = require("pdf-lib");

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log("  PASS", name);
    });
}

const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder("latin1").decode(b);

/** PDF with Helvetica/Times via drawText; returns bytes. */
async function drawPdf(draw) {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const times = await doc.embedFont(StandardFonts.TimesRoman);
  const page = doc.addPage([612, 792]);
  draw({ doc, helv, times, page, rgb });
  return doc.save({ useObjectStreams: false });
}

/** PDF page with a hand-crafted content stream + font resources. */
async function rawPdf(content, fontSetup) {
  const doc = await PDFDocument.create();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  const streamRef = doc.context.register(doc.context.flateStream(content));
  page.node.set(PDFName.of("Contents"), streamRef);
  const fonts = await fontSetup(doc, helv);
  page.node.set(PDFName.of("Resources"), doc.context.obj({ Font: fonts }));
  return doc.save({ useObjectStreams: false });
}

async function helvF1(doc, helv) {
  return doc.context.obj({ F1: helv.ref });
}

async function pageTexts(bytes, pageIndex) {
  const { runs } = await te.listPageRuns(bytes, pageIndex);
  return runs.map((r) => r.decoded);
}

async function lastError(fn) {
  try {
    await fn();
  } catch (e) {
    return e;
  }
  return null;
}

let idc = 0;
const eid = () => `e${++idc}`;

(async () => {
  /* ---------------- tokenizer ---------------- */
  await check("tokenizer tiles exactly and round-trips byte-identical", async () => {
    const source = enc("q BT /F1 12 Tf 1 0 0 1 72 700 Tm [(Hel) 40 (lo) -10 ( World)] TJ ET Q\n% a comment\n");
    const segs = cs.parseContentStream(source);
    let expect = 0;
    for (const s of segs) {
      assert.equal(s.start, expect);
      expect = s.end;
    }
    assert.equal(expect, source.length);
    const rebuilt = cs.rebuildStream(source, segs, new Map());
    assert.deepEqual([...rebuilt], [...source]);
    const tj = segs.find((s) => s.kind === "op" && s.op === "TJ");
    assert.ok(tj);
    assert.equal(tj.operands[0].t, "array");
    assert.equal(tj.operands[0].items.filter((i) => i.t === "string").length, 3);
  });

  await check("tokenizer captures inline images as one opaque segment", async () => {
    const bin = new Uint8Array([0, 1, 2, 0x20, 0x45, 0x58, 9, 200, 201]);
    const head = enc("q BI /W 1 /H 1 /CS /RGB /BPC 8 ID ");
    const tail = enc(" EI Q");
    const source = new Uint8Array(head.length + bin.length + tail.length);
    source.set(head);
    source.set(bin, head.length);
    source.set(tail, head.length + bin.length);
    const segs = cs.parseContentStream(source);
    const img = segs.find((s) => s.kind === "inline-image");
    assert.ok(img, "inline-image segment found");
    const slice = source.subarray(img.start, img.end);
    // Untouched segment bytes preserved in rebuild
    const rebuilt = cs.rebuildStream(source, segs, new Map());
    assert.deepEqual([...rebuilt], [...source]);
    void slice;
  });

  await check("literal string escapes + nesting decode correctly", async () => {
    const segs = cs.parseContentStream(enc("(a\\(b\\) (nested) \\101\\n) Tj"));
    const strTok = segs.find((s) => s.kind === "op").operands[0];
    assert.equal(strTok.t, "string");
    assert.equal(dec(strTok.bytes), "a(b) (nested) A" + String.fromCharCode(10));
  });

  /* ---------------- CMap ---------------- */
  await check("ToUnicode CMap: bfchar + bfrange + array forms", async () => {
    const cmap = [
      "1 begincmap",
      "2 beginbfchar",
      "<41> <0391>",
      "<42> <0042>",
      "2 endbfchar",
      "2 beginbfrange",
      "<43> <45> <0043>",
      "<61> <62> [<0061> <03B2>]",
      "2 endbfrange",
      "endcmap",
    ].join("\n");
    const m = te.parseToUnicodeCMap(cmap);
    assert.equal(m.get(0x41), "Α");
    assert.equal(m.get(0x42), "B");
    assert.equal(m.get(0x43), "C");
    assert.equal(m.get(0x44), "D");
    assert.equal(m.get(0x45), "E");
    assert.equal(m.get(0x61), "a");
    assert.equal(m.get(0x62), "β");
  });

  /* ---------------- walker ground truth (vs pdf.js probe) ---------------- */
  await check("walker origins match pdf.js ground truth (cm + T*)", async () => {
    const bytes = await rawPdf(
      [
        "q 2 0 0 2 10 20 cm BT /F1 12 Tf 1 0 0 1 50 300 Tm (AB) Tj (CD) Tj ET Q",
        "BT /F1 12 Tf 14 TL 1 0 0 1 100 500 Tm (Line1) Tj T* (Line2) Tj ET",
      ].join("\n"),
      helvF1
    );
    const { runs } = await te.listPageRuns(bytes, 0);
    const byText = new Map(runs.map((r) => [r.decoded, r]));
    assert.deepEqual(byText.get("AB").origin, { x: 110, y: 620 });
    assert.deepEqual(byText.get("Line1").origin, { x: 100, y: 500 });
    assert.deepEqual(byText.get("Line2").origin, { x: 100, y: 486 });
    assert.equal(byText.get("AB").fontSize, 12);
  });

  /* ---------------- alignment (synthetic) ---------------- */
  await check("alignment: whole / multi-run / substring / locked", async () => {
    const font = {
      resName: "F1", baseFont: "Helvetica", subtype: "Type1", kind: "simple",
      decodeMap: new Map([...Array(256).keys()].map((i) => [i, String.fromCharCode(i)])),
      encodeMap: new Map(), hasToUnicode: false, widths: new Map(), missingWidths: true,
    };
    const mkRun = (ordinal, text) => ({
      ordinal, segmentIndex: ordinal, op: "Tj", fontResName: "F1", fontSize: 12, font,
      bytes: enc(text), tjElementCharStarts: [], tjElementByteStarts: [], decoded: text,
      matrix: te.MAT_IDENTITY, origin: { x: 0, y: 0 }, fillColor: { r: 0, g: 0, b: 0 },
      renderMode: 0, horizScale: 100, tfSegment: ordinal,
    });
    const item = (str) => ({ str, fontName: "x", transform: [12, 0, 0, 12, 0, 0], width: 10, height: 12 });

    // whole single run
    let runs = [mkRun(0, "Hello World"), mkRun(1, "Next line")];
    let al = te.alignItems(runs, [item("Hello World"), item("Next line")]);
    assert.equal(al[0].kind, "edit");
    assert.deepEqual(al[0].runOrdinals, [0]);
    assert.equal(al[0].expectedText, "Hello World");

    // sequential Tj merged by pdf.js into one item spanning two runs
    runs = [mkRun(0, "AB"), mkRun(1, "CD")];
    al = te.alignItems(runs, [item("ABCD")]);
    assert.equal(al[0].kind, "edit");
    assert.deepEqual(al[0].runOrdinals, [0, 1]);
    assert.equal(al[0].expectedText, "ABCD");

    // substring split items inside one run
    runs = [mkRun(0, "Hello World 2026")];
    al = te.alignItems(runs, [item("Hello"), item("World"), item("2026")]);
    assert.equal(al[0].kind, "edit");
    assert.deepEqual(al[0].substring, { start: 0, end: 5 });
    assert.equal(al[1].kind, "edit");
    assert.deepEqual(al[1].substring, { start: 6, end: 11 });
    assert.deepEqual(al[2].substring, { start: 12, end: 16 });

    // locked: no match + empty
    runs = [mkRun(0, "Actual text")];
    al = te.alignItems(runs, [item(""), item("Phantom words"), item("Actual text")]);
    assert.equal(al[0].kind, "locked");
    assert.equal(al[0].reason, "empty");
    assert.equal(al[1].kind, "locked");
    assert.equal(al[1].reason, "no-match");
    assert.equal(al[2].kind, "edit"); // cursor NOT advanced by locked item
  });

  /* ---------------- Strategy A: in-place replace ---------------- */
  await check("in-place whole-run replacement removes old text from stream", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Invoice total: 100 USD", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { runs } = await te.listPageRuns(bytes, 0);
    const run = runs.find((r) => r.decoded.includes("Invoice"));
    assert.ok(run, "run found");
    const { bytes: out, report } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [run.ordinal],
      expectedText: run.decoded, newText: "Invoice total: 250 USD",
    }]);
    assert.equal(report[0].strategy, "inplace");
    const texts = await pageTexts(out, 0);
    assert.ok(texts.some((t) => t === "Invoice total: 250 USD"), JSON.stringify(texts));
    assert.ok(!texts.some((t) => t.includes("100 USD")), "old text gone");
    const doc = await PDFDocument.load(out);
    assert.equal(doc.getPageCount(), 1);
    assert.deepEqual(doc.getPage(0).getSize(), { width: 612, height: 792 });
  });

  await check("in-place substring replacement (number swap)", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Invoice total: 100 USD", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { runs } = await te.listPageRuns(bytes, 0);
    const run = runs[0];
    const start = run.decoded.indexOf("100");
    const { bytes: out, report } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [run.ordinal],
      substring: { start, end: start + 3 }, expectedText: "100", newText: "250",
    }]);
    assert.equal(report[0].strategy, "inplace");
    assert.deepEqual(await pageTexts(out, 0), ["Invoice total: 250 USD"]);
  });

  await check("delete text removes the run content", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Remove me please", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
      page.drawText("Keep this line", { x: 72, y: 660, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { runs } = await te.listPageRuns(bytes, 0);
    const target = runs.find((r) => r.decoded === "Remove me please");
    const { bytes: out } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [target.ordinal], expectedText: "Remove me please", newText: "",
    }]);
    const texts = await pageTexts(out, 0);
    assert.ok(!texts.join(" ").includes("Remove me"));
    assert.ok(texts.includes("Keep this line"));
  });

  await check("multi-page isolation: untouched pages decode identically", async () => {
    const doc = await PDFDocument.create();
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 3; i++) {
      const p = doc.addPage([612, 792]);
      p.drawText(`Page ${i + 1} content here`, { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    }
    const bytes = await doc.save({ useObjectStreams: false });
    const before = [await pageTexts(bytes, 0), await pageTexts(bytes, 1), await pageTexts(bytes, 2)];
    const { runs } = await te.listPageRuns(bytes, 1);
    const { bytes: out } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 1, runOrdinals: [runs[0].ordinal],
      expectedText: runs[0].decoded, newText: "Page 2 EDITED content",
    }]);
    assert.deepEqual(await pageTexts(out, 0), before[0]);
    assert.deepEqual(await pageTexts(out, 2), before[2]);
    assert.deepEqual(await pageTexts(out, 1), ["Page 2 EDITED content"]);
    const outDoc = await PDFDocument.load(out);
    assert.equal(outDoc.getPageCount(), 3);
  });

  /* ---------------- TJ arrays ---------------- */
  await check("TJ array: whole-op in-place replacement", async () => {
    const bytes = await rawPdf(
      "BT /F1 12 Tf 1 0 0 1 72 700 Tm [(Hel) 40 (lo) -10 ( World)] TJ ET",
      helvF1
    );
    const { runs } = await te.listPageRuns(bytes, 0);
    assert.equal(runs[0].decoded, "Hello World");
    const { bytes: out, report } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "Hello World", newText: "Hello Brave World",
    }]);
    assert.equal(report[0].strategy, "inplace");
    assert.deepEqual(await pageTexts(out, 0), ["Hello Brave World"]);
  });

  await check("TJ array: substring surgery across elements", async () => {
    const bytes = await rawPdf(
      "BT /F1 12 Tf 1 0 0 1 72 700 Tm [(Hel) 40 (lo) -10 ( World)] TJ ET",
      helvF1
    );
    const { bytes: out } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0],
      substring: { start: 6, end: 11 }, expectedText: "World", newText: "Mars",
    }]);
    assert.deepEqual(await pageTexts(out, 0), ["Hello Mars"]);
  });

  /* ---------------- sequential Tj merged item ---------------- */
  await check("sequential Tj in one BT: multi-run edit replaces + blanks", async () => {
    const bytes = await rawPdf(
      "BT /F1 12 Tf 1 0 0 1 72 700 Tm (AB) Tj (CD) Tj ET",
      helvF1
    );
    const { bytes: out, report } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0, 1], expectedText: "ABCD", newText: "WXYZ",
    }]);
    assert.equal(report[0].strategy, "inplace");
    const texts = await pageTexts(out, 0);
    assert.equal(texts[0], "WXYZ");
    assert.equal(texts[1], "");
  });

  /* ---------------- Strategy B: substitute ---------------- */
  await check("non-encodable font charset -> substitute (old op removed)", async () => {
    const bytes = await rawPdf("BT /F1 12 Tf 1 0 0 1 72 700 Tm (Cafe) Tj ET", async (doc) => {
      const fontDict = doc.context.obj({
        Type: PDFName.of("Font"), Subtype: PDFName.of("Type1"),
        BaseFont: PDFName.of("Helvetica"), Encoding: PDFName.of("MacRomanEncoding"),
      });
      return doc.context.obj({ F1: doc.context.register(fontDict) });
    });
    const { runs } = await te.listPageRuns(bytes, 0);
    assert.equal(runs[0].decoded, "Cafe");
    const { bytes: out, report } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "Cafe", newText: "Café",
    }]);
    assert.equal(report[0].strategy, "substitute");
    const texts = await pageTexts(out, 0);
    assert.ok(texts.includes("Café"), JSON.stringify(texts));
    assert.ok(!texts.includes("Cafe"), "original operator removed, not painted over");
    const doc = await PDFDocument.load(out);
    assert.equal(doc.getPageCount(), 1);
    // Position must be preserved: Café run renders at the original origin.
    const { runs: outRuns } = await te.listPageRuns(out, 0);
    const cafe = outRuns.find((r) => r.decoded === "Café");
    assert.ok(cafe && Math.abs(cafe.origin.x - 72) < 1 && Math.abs(cafe.origin.y - 700) < 1,
      JSON.stringify(cafe && cafe.origin));
  });

  await check("substitute under cm transform preserves origin (110,620)", async () => {
    // Same geometry as the pdf.js probe: cm 2 0 0 2 10 20, Tm 50 300, 12pt.
    const bytes = await rawPdf(
      "q 2 0 0 2 10 20 cm BT /F1 12 Tf 1 0 0 1 50 300 Tm (Cafe) Tj ET Q",
      async (doc) => {
        const fontDict = doc.context.obj({
          Type: PDFName.of("Font"), Subtype: PDFName.of("Type1"),
          BaseFont: PDFName.of("Helvetica"), Encoding: PDFName.of("MacRomanEncoding"),
        });
        return doc.context.obj({ F1: doc.context.register(fontDict) });
      }
    );
    const { bytes: out, report } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "Cafe", newText: "Café",
    }]);
    assert.equal(report[0].strategy, "substitute");
    const { runs } = await te.listPageRuns(out, 0);
    const cafe = runs.find((r) => r.decoded === "Café");
    assert.ok(cafe, JSON.stringify(runs.map((r) => r.decoded)));
    assert.ok(Math.abs(cafe.origin.x - 110) < 1 && Math.abs(cafe.origin.y - 620) < 1,
      JSON.stringify(cafe.origin));
  });

  /* ---------------- refusals (never corrupt) ---------------- */
  await check("unencodable replacement (emoji/CJK) is refused honestly", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Plain ASCII", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { runs } = await te.listPageRuns(bytes, 0);
    const err = await lastError(() => te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [runs[0].ordinal],
      expectedText: runs[0].decoded, newText: "Party 🎉 time",
    }]));
    assert.ok(err && /character/.test(err.message), err && err.message);
  });

  await check("stale expectedText guard aborts the export", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Original wording", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const err = await lastError(() => te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "Something else entirely", newText: "New",
    }]));
    assert.ok(err && /changed/.test(err.message), err && err.message);
  });

  await check("verification gate catches a mismatched output", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Check me", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const problems = await te.verifyTextEdits(
      bytes, bytes,
      [{ id: "x", pageIndex: 0, runOrdinals: [0], expectedText: "Check me", newText: "Changed!" }],
      [],
      [{ id: "x", strategy: "inplace", pageIndex: 0, outputRunOrdinals: [0] }]
    );
    assert.ok(problems.length > 0, JSON.stringify(problems));
  });

  /* ---------------- size + colour overrides ---------------- */
  await check("font-size override applies (exclusive Tf)", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Sized text", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { bytes: out } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "Sized text", newText: "Sized text", fontSize: 22,
    }]);
    const { runs } = await te.listPageRuns(out, 0);
    assert.equal(runs[0].decoded, "Sized text");
    assert.equal(runs[0].fontSize, 22);
  });

  await check("shared Tf: size change is refused, alignment flags it", async () => {
    const bytes = await rawPdf(
      "BT /F1 12 Tf 1 0 0 1 72 700 Tm (First) Tj 0 -20 Td (Second) Tj ET",
      helvF1
    );
    const { runs } = await te.listPageRuns(bytes, 0);
    assert.equal(runs.length, 2);
    const al = te.alignItems(runs, [
      { str: "First", transform: [12, 0, 0, 12, 72, 700], width: 30, height: 12 },
      { str: "Second", transform: [12, 0, 0, 12, 72, 680], width: 36, height: 12 },
    ]);
    assert.equal(al[0].canChangeSize, false);
    const err = await lastError(() => te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "First", newText: "First", fontSize: 20,
    }]));
    assert.ok(err && /shares/.test(err.message), err && err.message);
  });

  await check("colour override applies on in-place edits", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Colour me", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { bytes: out } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [0], expectedText: "Colour me", newText: "Colour me", colorHex: "#ff0000",
    }]);
    const { runs } = await te.listPageRuns(out, 0);
    assert.ok(Math.abs(runs[0].fillColor.r - 1) < 0.01 && runs[0].fillColor.g < 0.01, JSON.stringify(runs[0].fillColor));
  });

  /* ---------------- insertions ---------------- */
  await check("new text insertion lands at the requested point", async () => {
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Existing", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { bytes: out, report } = await te.applyTextEdits(bytes, [], [{
      id: eid(), pageIndex: 0, x: 100, y: 100, text: "Stamped note", fontSize: 12, colorHex: "#245bff", fontFamily: "helvetica",
    }]);
    assert.equal(report[0].strategy, "insert");
    const texts = await pageTexts(out, 0);
    assert.ok(texts.includes("Stamped note"), JSON.stringify(texts));
    const { runs } = await te.listPageRuns(out, 0);
    const ins = runs.find((r) => r.decoded === "Stamped note");
    assert.ok(Math.abs(ins.origin.x - 100) < 1 && Math.abs(ins.origin.y - 100) < 1, JSON.stringify(ins.origin));
  });

  /* ---------------- scanned page honesty ---------------- */
  await check("image-only page exposes zero editable runs (scanned honesty)", async () => {
    const doc = await PDFDocument.create();
    // 1x1 transparent PNG
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
      "base64"
    );
    const img = await doc.embedPng(png);
    const page = doc.addPage([612, 792]);
    page.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
    const bytes = await doc.save({ useObjectStreams: false });
    const { runs } = await te.listPageRuns(bytes, 0);
    assert.equal(runs.length, 0);
  });

  /* ---------------- family mapping ---------------- */
  await check("font family substitution mapping", async () => {
    assert.equal(te.standardFontName("times", true, false), "Times-Bold");
    assert.equal(te.standardFontName("helvetica", false, true), "Helvetica-Oblique");
    assert.equal(te.standardFontName("courier", true, true), "Courier-BoldOblique");
    assert.deepEqual(te.familyFromBaseFont("ABCDEE+TimesNewRomanPS-BoldItalic"), { family: "times", bold: true, italic: true });
    assert.deepEqual(te.familyFromBaseFont("ArialMT"), { family: "helvetica", bold: false, italic: false });
    assert.deepEqual(te.familyFromBaseFont("CourierNew"), { family: "courier", bold: false, italic: false });
  });

  /* ---------------- pdf.js cross-check (guarded) ---------------- */
  await check("pdf.js re-extraction confirms edited text (when pdf.js loads)", async () => {
    let pdfjs;
    try {
      pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    } catch {
      console.log("    (pdf.js unavailable in this environment — lib verification already passed)");
      return;
    }
    const bytes = await drawPdf(({ helv, page, rgb }) => {
      page.drawText("Invoice total: 100 USD", { x: 72, y: 700, size: 14, font: helv, color: rgb(0, 0, 0) });
    });
    const { runs } = await te.listPageRuns(bytes, 0);
    const { bytes: out } = await te.applyTextEdits(bytes, [{
      id: eid(), pageIndex: 0, runOrdinals: [runs[0].ordinal],
      expectedText: runs[0].decoded, newText: "Invoice total: 250 USD",
    }]);
    const d = await pdfjs.getDocument({ data: out }).promise;
    const pg = await d.getPage(1);
    const tc = await pg.getTextContent();
    const text = tc.items.map((i) => i.str).join(" ");
    assert.ok(text.includes("250 USD"), text);
    assert.ok(!text.includes("100 USD"), text);
    if (typeof d.destroy === "function") await d.destroy();
  });

  console.log(`\nPDF text-edit: ${passed} checks passed.`);
})().catch((e) => {
  console.error("\nFAILED:", e && e.stack ? e.stack : e);
  process.exit(1);
});
