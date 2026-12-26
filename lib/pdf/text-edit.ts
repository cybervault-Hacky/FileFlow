/**
 * Genuine in-browser PDF text editing on pdf-lib + a content-stream
 * tokenizer (./content-stream.ts).
 *
 * What "genuine" means here: edits rewrite the text-showing operators
 * (Tj/TJ/'/") inside the page content stream itself. Replaced text is
 * removed/re-encoded in the stream — never merely painted over with a
 * white rectangle. Untouched operators are re-emitted byte-for-byte.
 *
 * Two strategies, chosen per edit and reported to the caller:
 *  - "inplace": the original font is kept. The replacement string is
 *    re-encoded with the font's own encoding (WinAnsi / Standard /
 *    Differences / ToUnicode reverse map), so glyphs, metrics and
 *    layout survive exactly. Only possible for simple fonts when every
 *    new character exists in that encoding.
 *  - "substitute": the original text operator is deleted and the new
 *    text is appended as a self-contained q…Q block at the same
 *    position/matrix/colour with an embedded standard font. The
 *    original text is genuinely gone from the stream, but the
 *    typeface may differ — always disclosed, never disguised.
 *
 * Anything else (text inside form XObjects, outlined/vector text,
 * Type3 glyphs for in-place edits, unencodable characters) is refused
 * with a reason. Every export is verified by re-parsing: page count
 * and dimensions must match, replaced text must be present and
 * removed text absent. Verification failure aborts the export.
 *
 * Scanned pages have no text operators at all, so there is nothing to
 * rewrite — the UI directs those to OCR instead of pretending.
 */
import {
  parseContentStream, rebuildStream, serializeOp, serializeToken,
  numToken, nameToken, stringToken, joinBytes,
  type Segment, type Token,
} from "./content-stream";
import { PdfProcessingError } from "./types";
import { hexToRgb } from "./page-editor";

/* ============================================================ matrices */

export interface Mat { a: number; b: number; c: number; d: number; e: number; f: number }
export const MAT_IDENTITY: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** Apply m1 first, then m2 (PDF row-vector convention). */
export function matMultiply(m1: Mat, m2: Mat): Mat {
  return {
    a: m1.a * m2.a + m1.b * m2.c,
    b: m1.a * m2.b + m1.b * m2.d,
    c: m1.c * m2.a + m1.d * m2.c,
    d: m1.c * m2.b + m1.d * m2.d,
    e: m1.e * m2.a + m1.f * m2.c + m2.e,
    f: m1.e * m2.b + m1.f * m2.d + m2.f,
  };
}
export function matApply(m: Mat, x: number, y: number): { x: number; y: number } {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}
export function matInvert(m: Mat): Mat | null {
  const det = m.a * m.d - m.b * m.c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return {
    a: m.d / det,
    b: -m.b / det,
    c: -m.c / det,
    d: m.a / det,
    e: (m.c * m.f - m.d * m.e) / det,
    f: (m.b * m.e - m.a * m.f) / det,
  };
}
const matFromNums = (v: number[]): Mat => ({ a: v[0], b: v[1], c: v[2], d: v[3], e: v[4], f: v[5] });
const matNums = (m: Mat): number[] => [m.a, m.b, m.c, m.d, m.e, m.f];

/* ========================================================= encodings */

function buildWinAnsi(): Map<number, string> {
  const m = new Map<number, string>();
  for (let i = 0; i < 256; i++) m.set(i, "\uFFFD");
  for (let i = 0x20; i <= 0x7e; i++) m.set(i, String.fromCharCode(i));
  // 0x80–0x9F per PDF WinAnsiEncoding (CP1252 superset positions)
  const hi: Record<number, number> = {
    0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026,
    0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160,
    0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019,
    0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
    0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153,
    0x9e: 0x017e, 0x9f: 0x0178,
  };
  for (const [k, v] of Object.entries(hi)) m.set(Number(k), String.fromCodePoint(v));
  for (let i = 0xa0; i <= 0xff; i++) m.set(i, String.fromCharCode(i)); // Latin-1
  m.set(0x0a, "\n");
  m.set(0x0d, "\r");
  m.set(0x09, "\t");
  return m;
}

function buildStandardEncoding(): Map<number, string> {
  const m = new Map<number, string>();
  for (let i = 0; i < 256; i++) m.set(i, "\uFFFD");
  // ASCII printable range matches WinAnsi (glyph-for-glyph in StandardEncoding)
  const win = buildWinAnsi();
  for (let i = 0x20; i <= 0x7e; i++) m.set(i, win.get(i)!);
  m.set(0x09, "\t");
  m.set(0x0a, "\n");
  m.set(0x0d, "\r");
  // StandardEncoding high half (PDF Annex D): differences from WinAnsi at
  // 0x60 (quoteleft) and the 0xA1+ symbol block.
  m.set(0x60, "\u2018");
  const high: Record<number, number> = {
    0xa1: 0x00a1, 0xa2: 0x00a2, 0xa3: 0x00a3, 0xa9: 0x00a9, 0xaa: 0x00aa,
    0xab: 0x00ab, 0xac: 0x00ac, 0xae: 0x00ae, 0xaf: 0x00af, 0xb0: 0x00b0,
    0xb1: 0x00b1, 0xb4: 0x00b4, 0xb5: 0x00b5, 0xb8: 0x00b8, 0xb9: 0x00b9,
    0xba: 0x00ba, 0xbb: 0x00bb, 0xbc: 0x00bc, 0xbd: 0x00bd, 0xbe: 0x00be,
    0xbf: 0x00bf, 0xc0: 0x00c0, 0xc1: 0x00c1, 0xc2: 0x00c2, 0xc3: 0x00c3,
    0xc4: 0x00c4, 0xc5: 0x00c5, 0xc6: 0x00c6, 0xc8: 0x00c8, 0xc9: 0x00c9,
    0xca: 0x00ca, 0xcb: 0x00cb, 0xcc: 0x00cc, 0xcd: 0x00cd, 0xce: 0x00ce,
    0xcf: 0x00cf, 0xd0: 0x00d0, 0xd1: 0x00d1, 0xd2: 0x00d2, 0xd3: 0x00d3,
    0xd4: 0x00d4, 0xd5: 0x00d5, 0xd6: 0x00d6, 0xd7: 0x00d7, 0xd8: 0x00d8,
    0xd9: 0x00d9, 0xda: 0x00da, 0xdb: 0x00db, 0xdc: 0x00dc, 0xdd: 0x00dd,
    0xde: 0x00de, 0xdf: 0x00df, 0xe0: 0x00e0, 0xe1: 0x00e1, 0xe2: 0x00e2,
    0xe3: 0x00e3, 0xe4: 0x00e4, 0xe5: 0x00e5, 0xe6: 0x00e6, 0xe7: 0x00e7,
    0xe8: 0x00e8, 0xe9: 0x00e9, 0xea: 0x00ea, 0xeb: 0x00eb, 0xec: 0x00ec,
    0xed: 0x00ed, 0xee: 0x00ee, 0xef: 0x00ef, 0xf0: 0x00f0, 0xf1: 0x00f1,
    0xf2: 0x00f2, 0xf3: 0x00f3, 0xf4: 0x00f4, 0xf5: 0x00f5, 0xf6: 0x00f6,
    0xf8: 0x00f8, 0xf9: 0x00f9, 0xfa: 0x00fa, 0xfb: 0x00fb, 0xfc: 0x00fc,
    0xfd: 0x00fd, 0xfe: 0x00fe,
  };
  for (const [k, v] of Object.entries(high)) m.set(Number(k), String.fromCodePoint(v));
  return m;
}

const WINANSI = buildWinAnsi();
const STDENC = buildStandardEncoding();

/** Minimal Adobe Glyph List subset (Latin + common symbols) for /Differences. */
const GLYPH_TO_UNICODE: Record<string, string> = {
  space: " ", exclam: "!", quotedbl: '"', numbersign: "#", dollar: "$", percent: "%",
  ampersand: "&", quotesingle: "'", parenleft: "(", parenright: ")", asterisk: "*",
  plus: "+", comma: ",", hyphen: "-", period: ".", slash: "/", zero: "0", one: "1",
  two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  colon: ":", semicolon: ";", less: "<", equal: "=", greater: ">", question: "?",
  at: "@", bracketleft: "[", backslash: "\\", bracketright: "]", asciicircum: "^",
  underscore: "_", grave: "`", braceleft: "{", bar: "|", braceright: "}", asciitilde: "~",
  Euro: "\u20AC", bullet: "\u2022", ellipsis: "\u2026", endash: "\u2013", emdash: "\u2014",
  quoteleft: "\u2018", quoteright: "\u2019", quotedblleft: "\u201C", quotedblright: "\u201D",
  singlequote: "\u2019", quotedblbase: "\u201E", quotesinglbase: "\u201A",
  dagger: "\u2020", daggerdbl: "\u2021", perthousand: "\u2030", trademark: "\u2122",
  guilsinglleft: "\u2039", guilsinglright: "\u203A", guillemotleft: "\u00AB", guillemotright: "\u00BB",
  fi: "fi", fl: "fl", ffi: "ffi", ffl: "ffl",
  currency: "\u00A4", cent: "\u00A2", sterling: "\u00A3", yen: "\u00A5",
  brokenbar: "\u00A6", section: "\u00A7", dieresis: "\u00A8", copyright: "\u00A9",
  ordfeminine: "\u00AA", logicalnot: "\u00AC", registered: "\u00AE", macron: "\u00AF",
  degree: "\u00B0", plusminus: "\u00B1", super1: "\u00B9", super2: "\u00B2", super3: "\u00B3",
  acute: "\u00B4", mu: "\u00B5", paragraph: "\u00B6", periodcentered: "\u00B7",
  cedilla: "\u00B8", ordmasculine: "\u00BA", onequarter: "\u00BC", onehalf: "\u00BD",
  threequarters: "\u00BE", questiondown: "\u00BF", exclamdown: "\u00A1",
  fraction: "/", dotlessi: "\u0131",
};
for (let c = 0x41; c <= 0x5a; c++) GLYPH_TO_UNICODE[String.fromCharCode(c)] = String.fromCharCode(c);
for (let c = 0x61; c <= 0x7a; c++) GLYPH_TO_UNICODE[String.fromCharCode(c)] = String.fromCharCode(c);
// Latin-1 accented letters by glyph name (common in Differences arrays)
for (const [name, cp] of Object.entries({
  Agrave: 0xc0, Aacute: 0xc1, Acircumflex: 0xc2, Atilde: 0xc3, Adieresis: 0xc4, Aring: 0xc5,
  AE: 0xc6, Ccedilla: 0xc7, Egrave: 0xc8, Eacute: 0xc9, Ecircumflex: 0xca, Edieresis: 0xcb,
  Igrave: 0xcc, Iacute: 0xcd, Icircumflex: 0xce, Idieresis: 0xcf, Eth: 0xd0, Ntilde: 0xd1,
  Ograve: 0xd2, Oacute: 0xd3, Ocircumflex: 0xd4, Otilde: 0xd5, Odieresis: 0xd6,
  multiply: 0xd7, Oslash: 0xd8, Ugrave: 0xd9, Uacute: 0xda, Ucircumflex: 0xdb, Udieresis: 0xdc,
  Yacute: 0xdd, Thorn: 0xde, germandbls: 0xdf,
  agrave: 0xe0, aacute: 0xe1, acircumflex: 0xe2, atilde: 0xe3, adieresis: 0xe4, aring: 0xe5,
  ae: 0xe6, ccedilla: 0xe7, egrave: 0xe8, eacute: 0xe9, ecircumflex: 0xea, edieresis: 0xeb,
  igrave: 0xec, iacute: 0xed, icircumflex: 0xee, idieresis: 0xef, eth: 0xf0, ntilde: 0xf1,
  ograve: 0xf2, oacute: 0xf3, ocircumflex: 0xf4, otilde: 0xf5, odieresis: 0xf6,
  divide: 0xf7, oslash: 0xf8, ugrave: 0xf9, uacute: 0xfa, ucircumflex: 0xfb, udieresis: 0xfc,
  yacute: 0xfd, thorn: 0xfe, ydieresis: 0xff, Scaron: 0x160, scaron: 0x161, Zcaron: 0x17d,
  zcaron: 0x17e, OE: 0x152, oe: 0x153, Ydieresis: 0x178, florin: 0x192, circumflex: 0x2c6, tilde: 0x2dc,
})) GLYPH_TO_UNICODE[name] = String.fromCodePoint(cp);

function glyphNameToUnicode(name: string): string | null {
  if (GLYPH_TO_UNICODE[name] !== undefined) return GLYPH_TO_UNICODE[name];
  let m = /^uni([0-9a-fA-F]{4})$/.exec(name);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  m = /^u([0-9a-fA-F]{4,6})$/.exec(name);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  return null;
}

function reverseMap(decode: Map<number, string>): Map<string, number> {
  const rev = new Map<string, number>();
  for (const [code, uni] of [...decode.entries()].sort((a, b) => a[0] - b[0])) {
    if (!uni || uni === "\uFFFD" || uni.length !== 1) continue;
    if (!rev.has(uni)) rev.set(uni, code);
  }
  return rev;
}

/** Can every char of `text` be encoded with this reverse map? */
export function isEncodable(text: string, encode: Map<string, number>): boolean {
  for (const ch of text) {
    if (ch.length !== 1 || !encode.has(ch)) return false;
  }
  return true;
}

export function encodeWithMap(text: string, encode: Map<string, number>): Uint8Array | null {
  const out: number[] = [];
  for (const ch of text) {
    const b = encode.get(ch);
    if (b === undefined || ch.length !== 1) return null;
    out.push(b);
  }
  return Uint8Array.from(out);
}

/* ============================================================ CMap parse */

/** Parse a ToUnicode CMap stream into code -> unicode map. */
export function parseToUnicodeCMap(text: string): Map<number, string> {
  const map = new Map<number, string>();
  const hex = (s: string) => {
    const clean = s.replace(/<|>/g, "").trim();
    if (!clean) return null;
    const bytes: number[] = [];
    for (let i = 0; i < clean.length; i += 2) bytes.push(parseInt(clean.slice(i, i + 2) || "0", 16));
    // dst is UTF-16BE
    let uni = "";
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      uni += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    if (bytes.length % 2 === 1) uni += String.fromCharCode(bytes[bytes.length - 1]);
    return uni;
  };
  const codeOf = (s: string) => parseInt(s.replace(/<|>/g, "").trim() || "0", 16);
  // bfchar: <src> <dst> pairs inside beginbfchar blocks (parse globally — keys are unambiguous)
  const bfchar = /beg(?:inbfchar)([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfchar.exec(text))) {
    const pairs = m[1].match(/<([0-9a-fA-F\s]+)>/g) ?? [];
    for (let i = 0; i + 1 < pairs.length; i += 2) {
      const src = codeOf(pairs[i]);
      const dst = hex(pairs[i + 1]);
      if (dst !== null) map.set(src, dst);
    }
  }
  const bfrange = /beg(?:inbfrange)([\s\S]*?)endbfrange/g;
  while ((m = bfrange.exec(text))) {
    const block = m[1];
    // array form: <lo> <hi> [<d1> <d2> ...]
    const arrayRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]*)\]/g;
    let am: RegExpExecArray | null;
    const arraySpans: Array<[number, number]> = [];
    while ((am = arrayRe.exec(block))) {
      arraySpans.push([am.index, am.index + am[0].length]);
      let lo = codeOf(am[1]);
      const dsts = am[3].match(/<([0-9a-fA-F\s]+)>/g) ?? [];
      for (const d of dsts) {
        const uni = hex(d);
        if (uni !== null) map.set(lo, uni);
        lo++;
      }
    }
    // range form: <lo> <hi> <dstStart> (sequential dst)
    const rangeRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    while ((m = rangeRe.exec(block))) {
      if (arraySpans.some(([a, b]) => m!.index >= a && m!.index < b)) continue;
      const lo = codeOf(m[1]);
      const hi = codeOf(m[2]);
      const dst0 = m[3];
      if (hi - lo > 65536) continue;
      for (let code = lo; code <= hi; code++) {
        const off = code - lo;
        const dstHex = (parseInt(dst0, 16) + off).toString(16).padStart(dst0.length, "0");
        const uni = hex(`<${dstHex}>`);
        if (uni !== null) map.set(code, uni);
      }
    }
  }
  return map;
}

/* ============================================================ font info */

export interface FontInfo {
  resName: string;
  baseFont: string;
  subtype: string;
  kind: "simple" | "cid" | "type3";
  decodeMap: Map<number, string>;
  encodeMap: Map<string, number>;
  hasToUnicode: boolean;
  widths: Map<number, number>;
  missingWidths: boolean;
}

function decodeRunBytes(font: FontInfo, bytes: Uint8Array): string {
  let out = "";
  if (font.kind === "cid") {
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      out += font.decodeMap.get(code) ?? "\uFFFD";
    }
    if (bytes.length % 2 === 1) out += "\uFFFD";
    return out;
  }
  for (const b of bytes) out += font.decodeMap.get(b) ?? "\uFFFD";
  return out;
}

/** Width of a single-byte code in thousandths of an em, or null if unknown. */
function glyphWidth(font: FontInfo, code: number): number | null {
  const w = font.widths.get(code);
  return w === undefined ? null : w;
}

/* ============================================================ page walk */

export interface PageRun {
  ordinal: number;
  segmentIndex: number;
  op: "Tj" | "TJ" | "'" | '"';
  fontResName: string | null;
  fontSize: number;
  font: FontInfo | null;
  bytes: Uint8Array;
  /** For TJ: char offset in decoded text where each string element starts. */
  tjElementCharStarts: number[];
  tjElementByteStarts: number[];
  decoded: string;
  /** Tm × CTM at show time (no font-size scaling). */
  matrix: Mat;
  /** Origin (user space) or null when an earlier advance was unknowable. */
  origin: { x: number; y: number } | null;
  fillColor: { r: number; g: number; b: number } | null;
  renderMode: number;
  horizScale: number;
  /** Segment index of the governing Tf operator (for size-change exclusivity). */
  tfSegment: number;
}

interface TextState {
  fontName: string | null;
  fontSize: number;
  tc: number;
  tw: number;
  tz: number;
  tl: number;
  tr: number;
  ts: number;
  tfSegment: number;
}
interface GState {
  ctm: Mat;
  ts: TextState;
  fill: { r: number; g: number; b: number } | null;
  fillSpace: string; // DeviceGray | DeviceRGB | DeviceCMYK | Pattern | other | unknown
}

const cmykToRgb = (c: number, m: number, y: number, k: number) => ({
  r: (1 - c) * (1 - k),
  g: (1 - m) * (1 - k),
  b: (1 - y) * (1 - k),
});

function numOps(operands: Token[]): number[] {
  return operands.map((t) => (t.t === "number" ? t.value : NaN));
}

/**
 * Walk a page's content segments tracking graphics/text state and
 * collect every text-showing run with its decoded text, position,
 * matrix, and colour. Sequential Tj advances are computed from font
 * widths when available; when a width is unknowable, subsequent
 * origins in that BT are marked null (alignment falls back to order).
 */
export function walkRuns(segments: Segment[], fonts: Map<string, FontInfo>): PageRun[] {
  const runs: PageRun[] = [];
  let gstate: GState = {
    ctm: MAT_IDENTITY,
    ts: { fontName: null, fontSize: 0, tc: 0, tw: 0, tz: 100, tl: 0, tr: 0, ts: 0, tfSegment: -1 },
    fill: { r: 0, g: 0, b: 0 },
    fillSpace: "DeviceGray",
  };
  const stack: GState[] = [];
  let tm: Mat = MAT_IDENTITY;
  let tlm: Mat = MAT_IDENTITY;
  let originKnown = true;

  const cloneState = (s: GState): GState => ({
    ctm: { ...s.ctm },
    ts: { ...s.ts },
    fill: s.fill ? { ...s.fill } : null,
    fillSpace: s.fillSpace,
  });

  segments.forEach((seg, segIdx) => {
    if (seg.kind !== "op") return;
    const ops = seg.operands;
    const nums = numOps(ops);
    switch (seg.op) {
      case "q":
        stack.push(cloneState(gstate));
        break;
      case "Q":
        if (stack.length) gstate = stack.pop()!;
        break;
      case "cm":
        if (nums.length >= 6 && nums.every(Number.isFinite)) {
          gstate.ctm = matMultiply(matFromNums(nums), gstate.ctm);
        }
        break;
      case "BT":
        tm = MAT_IDENTITY;
        tlm = MAT_IDENTITY;
        originKnown = true;
        break;
      case "ET":
        break;
      case "Tc":
        if (Number.isFinite(nums[0])) gstate.ts.tc = nums[0];
        break;
      case "Tw":
        if (Number.isFinite(nums[0])) gstate.ts.tw = nums[0];
        break;
      case "Tz":
        if (Number.isFinite(nums[0])) gstate.ts.tz = nums[0];
        break;
      case "TL":
        if (Number.isFinite(nums[0])) gstate.ts.tl = nums[0];
        break;
      case "Tr":
        if (Number.isFinite(nums[0])) gstate.ts.tr = Math.trunc(nums[0]);
        break;
      case "Ts":
        if (Number.isFinite(nums[0])) gstate.ts.ts = nums[0];
        break;
      case "Tf": {
        const nameTok = ops[0];
        if (nameTok && nameTok.t === "name") gstate.ts.fontName = nameTok.name;
        if (Number.isFinite(nums[1])) gstate.ts.fontSize = nums[1];
        gstate.ts.tfSegment = segIdx;
        break;
      }
      case "Td":
      case "TD": {
        if (nums.length >= 2 && nums.every(Number.isFinite)) {
          tlm = matMultiply({ a: 1, b: 0, c: 0, d: 1, e: nums[0], f: nums[1] }, tlm);
          tm = tlm;
          originKnown = true;
          if (seg.op === "TD") gstate.ts.tl = -nums[1];
        }
        break;
      }
      case "Tm":
        if (nums.length >= 6 && nums.every(Number.isFinite)) {
          tm = matFromNums(nums);
          tlm = tm;
          originKnown = true;
        }
        break;
      case "T*": {
        tlm = matMultiply({ a: 1, b: 0, c: 0, d: 1, e: 0, f: -gstate.ts.tl }, tlm);
        tm = tlm;
        originKnown = true;
        break;
      }
      case "g":
        if (Number.isFinite(nums[0])) {
          gstate.fill = { r: nums[0], g: nums[0], b: nums[0] };
          gstate.fillSpace = "DeviceGray";
        }
        break;
      case "rg":
        if (nums.length >= 3 && nums.slice(0, 3).every(Number.isFinite)) {
          gstate.fill = { r: nums[0], g: nums[1], b: nums[2] };
          gstate.fillSpace = "DeviceRGB";
        }
        break;
      case "k":
        if (nums.length >= 4 && nums.slice(0, 4).every(Number.isFinite)) {
          gstate.fill = cmykToRgb(nums[0], nums[1], nums[2], nums[3]);
          gstate.fillSpace = "DeviceCMYK";
        }
        break;
      case "cs": {
        const t0 = ops[0];
        gstate.fillSpace = t0 && t0.t === "name" ? t0.name : "unknown";
        break;
      }
      case "sc":
      case "scn": {
        if (gstate.fillSpace === "DeviceGray" && Number.isFinite(nums[0])) {
          gstate.fill = { r: nums[0], g: nums[0], b: nums[0] };
        } else if (gstate.fillSpace === "DeviceRGB" && nums.length >= 3) {
          gstate.fill = { r: nums[0], g: nums[1], b: nums[2] };
        } else if (gstate.fillSpace === "DeviceCMYK" && nums.length >= 4) {
          gstate.fill = cmykToRgb(nums[0], nums[1], nums[2], nums[3]);
        } else {
          gstate.fill = null;
        }
        break;
      }
      case "Tj":
      case "TJ":
      case "'":
      case '"': {
        if (seg.op === "'") {
          tlm = matMultiply({ a: 1, b: 0, c: 0, d: 1, e: 0, f: -gstate.ts.tl }, tlm);
          tm = tlm;
          originKnown = true;
        } else if (seg.op === '"') {
          if (Number.isFinite(nums[0])) gstate.ts.tw = nums[0];
          if (Number.isFinite(nums[1])) gstate.ts.tc = nums[1];
          tlm = matMultiply({ a: 1, b: 0, c: 0, d: 1, e: 0, f: -gstate.ts.tl }, tlm);
          tm = tlm;
          originKnown = true;
        }
        const font = gstate.ts.fontName ? fonts.get(gstate.ts.fontName) ?? null : null;
        const textMatrix = matMultiply(tm, gstate.ctm);
        const origin = originKnown ? { x: textMatrix.e, y: textMatrix.f } : null;
        let bytesAll = new Uint8Array(0);
        const tjCharStarts: number[] = [];
        const tjByteStarts: number[] = [];
        let decoded = "";
        const pushBytes = (b: Uint8Array) => {
          tjCharStarts.push(decoded.length);
          tjByteStarts.push(bytesAll.length);
          if (font) decoded += decodeRunBytes(font, b);
          const merged = new Uint8Array(bytesAll.length + b.length);
          merged.set(bytesAll);
          merged.set(b, bytesAll.length);
          bytesAll = merged;
        };
        if (seg.op === "TJ") {
          const arr = ops[0];
          if (arr && arr.t === "array") {
            for (const el of arr.items) {
              if (el.t === "string") pushBytes(el.bytes);
            }
          }
        } else {
          const strTok = seg.op === "Tj" ? ops[0] : seg.op === "'" ? ops[0] : ops[2];
          if (strTok && strTok.t === "string") pushBytes(strTok.bytes);
        }
        runs.push({
          ordinal: runs.length,
          segmentIndex: segIdx,
          op: seg.op,
          fontResName: gstate.ts.fontName,
          fontSize: gstate.ts.fontSize,
          font,
          bytes: bytesAll,
          tjElementCharStarts: tjCharStarts,
          tjElementByteStarts: tjByteStarts,
          decoded,
          matrix: textMatrix,
          origin,
          fillColor: gstate.fill ? { ...gstate.fill } : null,
          renderMode: gstate.ts.tr,
          horizScale: gstate.ts.tz,
          tfSegment: gstate.ts.tfSegment,
        });
        // Advance Tm by the shown width (when computable).
        let advance: number | null = 0;
        const fs = gstate.ts.fontSize;
        const th = gstate.ts.tz / 100;
        if (font && fs > 0) {
          const advanceForBytes = (b: Uint8Array): number | null => {
            let a = 0;
            if (font.kind === "cid") {
              for (let i = 0; i + 1 < b.length; i += 2) {
                const w = font.widths.get((b[i] << 8) | b[i + 1]);
                if (w === undefined) return null;
                a += (w / 1000) * fs * th + gstate.ts.tc * th;
              }
              return a;
            }
            for (const byte of b) {
              const w = glyphWidth(font, byte);
              if (w === null) return null;
              a += (w / 1000) * fs * th + gstate.ts.tc * th;
              if (byte === 0x20) a += gstate.ts.tw * th;
            }
            return a;
          };
          if (seg.op === "TJ") {
            const arr = ops[0];
            let total: number | null = 0;
            if (arr && arr.t === "array") {
              for (const el of arr.items) {
                if (el.t === "string") {
                  const part = advanceForBytes(el.bytes);
                  if (part === null || total === null) total = null;
                  else total += part;
                } else if (el.t === "number" && total !== null) {
                  total += (-el.value / 1000) * fs * th;
                }
              }
            }
            advance = total;
          } else {
            advance = advanceForBytes(bytesAll);
          }
        } else {
          advance = null;
        }
        if (advance !== null && Number.isFinite(advance)) {
          tm = matMultiply({ a: 1, b: 0, c: 0, d: 1, e: advance, f: 0 }, tm);
        } else {
          originKnown = false;
        }
        break;
      }
      default:
        break;
    }
  });
  return runs;
}

/** End-of-stream CTM (for substitute appends placed after all content). */
export function streamEndCtm(segments: Segment[]): Mat {
  let ctm: Mat = MAT_IDENTITY;
  const stack: Mat[] = [];
  for (const seg of segments) {
    if (seg.kind !== "op") continue;
    if (seg.op === "q") stack.push(ctm);
    else if (seg.op === "Q") {
      if (stack.length) ctm = stack.pop()!;
    } else if (seg.op === "cm") {
      const nums = numOps(seg.operands);
      if (nums.length >= 6 && nums.every(Number.isFinite)) {
        ctm = matMultiply(matFromNums(nums), ctm);
      }
    }
  }
  return ctm;
}

/* ============================================================== alignment */

export interface PdfJsTextItemLike {
  str: string;
  fontName?: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

export type ItemAlignment =
  | {
      kind: "edit";
      runOrdinals: number[];
      /** Present for single-run substring edits (decoded char offsets). */
      substring?: { start: number; end: number };
      fontResName: string | null;
      fontSize: number;
      origin: { x: number; y: number } | null;
      matrix: Mat;
      fillColor: { r: number; g: number; b: number } | null;
      expectedText: string;
      canChangeSize: boolean;
      canChangeColor: boolean;
    }
  | { kind: "locked"; reason: "empty" | "no-match" | "partial-run" };

function normalizeWithMap(s: string): { norm: string; map: number[] } {
  // Collapse whitespace runs to one space; map[i] = original index of norm[i].
  let norm = "";
  const map: number[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      if (norm.length && !norm.endsWith(" ")) {
        norm += " ";
        map.push(i);
      }
      i++;
      while (i < s.length && /\s/.test(s[i])) i++;
      continue;
    }
    norm += ch;
    map.push(i);
    i++;
  }
  if (norm.endsWith(" ")) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}
const normalizeStr = (s: string) => normalizeWithMap(s).norm;

/**
 * Align pdf.js text items (in extraction order) to content-stream runs
 * (in stream order). Order-preserving greedy alignment:
 *  - exact whole-run match (possibly spanning several runs),
 *  - else a clean substring inside the current run,
 *  - else the item is locked (never guessed).
 * Returns one alignment per input item.
 */
export function alignItems(runs: PageRun[], items: PdfJsTextItemLike[]): ItemAlignment[] {
  const runNorms = runs.map((r) => normalizeWithMap(r.decoded));
  const out: ItemAlignment[] = [];
  let runIdx = 0;
  let charCursor = 0; // normalized offset inside runIdx

  const advancePastRun = () => {
    runIdx++;
    charCursor = 0;
  };

  const makeEdit = (
    itemIdx: number,
    runOrdinals: number[],
    substring: { start: number; end: number } | undefined,
    endRunIdx: number,
    endCharCursor: number
  ): ItemAlignment => {
    const first = runs[runOrdinals[0]];
    const item = items[itemIdx];
    const origin = first.origin;
    // Size change is safe only when exactly one run is governed by the Tf op.
    const sameTf = runs.filter((r) => r.tfSegment === first.tfSegment).length;
    const wholeOpUnit = runOrdinals.length === 1 && !substring;
    const seg = runOrdinals.map((o) => runs[o].decoded).join("");
    void item;
    return {
      kind: "edit",
      runOrdinals,
      ...(substring ? { substring } : {}),
      fontResName: first.fontResName,
      fontSize: first.fontSize,
      origin,
      matrix: first.matrix,
      fillColor: first.fillColor,
      expectedText: substring ? runs[runOrdinals[0]].decoded.slice(substring.start, substring.end) : seg,
      canChangeSize: wholeOpUnit && sameTf === 1 && runOrdinals.length === 1,
      canChangeColor: wholeOpUnit,
    };
    void endRunIdx;
    void endCharCursor;
  };

  items.forEach((item, itemIdx) => {
    const itemNorm = normalizeStr(item.str ?? "");
    if (!itemNorm) {
      out.push({ kind: "locked", reason: "empty" });
      return;
    }
    // Skip exhausted runs
    while (runIdx < runs.length && charCursor >= runNorms[runIdx].norm.length) advancePastRun();

    // (a) whole run(s) from a clean boundary: item == runs[runIdx..] concat.
    // (Only at charCursor 0 — a partially consumed run is handled as a
    // substring below, never as a whole-op replacement.)
    if (charCursor === 0) {
      let accRaw = "";
      const ords: number[] = [];
      let r = runIdx;
      let matchedEnd = -1;
      for (let k = 0; k < 5 && r < runs.length; k++) {
        accRaw += runs[r].decoded;
        ords.push(runs[r].ordinal);
        const cand = normalizeStr(accRaw);
        if (cand === itemNorm) {
          matchedEnd = r;
          break;
        }
        if (!itemNorm.startsWith(cand) && cand.length >= itemNorm.length) break;
        r++;
      }
      if (matchedEnd >= 0) {
        const al = makeEdit(itemIdx, ords, undefined, matchedEnd, 0);
        out.push(al);
        runIdx = matchedEnd + 1;
        charCursor = 0;
        return;
      }
    }

    // (b) substring inside the current run, at or after the cursor
    if (runIdx < runs.length) {
      const { norm, map } = runNorms[runIdx];
      const at = norm.indexOf(itemNorm, charCursor);
      if (at >= 0) {
        const origStart = map[at];
        const origEnd = at + itemNorm.length < map.length ? map[at + itemNorm.length] : runs[runIdx].decoded.length;
        // Boundaries must land on decoded-piece boundaries (ligature safety):
        // approximated by requiring the raw slice to re-normalize to the item.
        if (normalizeStr(runs[runIdx].decoded.slice(origStart, origEnd)) === itemNorm) {
          const al = makeEdit(itemIdx, [runs[runIdx].ordinal], { start: origStart, end: origEnd }, runIdx, at + itemNorm.length);
          out.push(al);
          charCursor = at + itemNorm.length;
          if (charCursor >= norm.length) advancePastRun();
          return;
        }
        out.push({ kind: "locked", reason: "partial-run" });
        return;
      }
    }

    out.push({ kind: "locked", reason: "no-match" });
  });
  return out;
}

/* ============================================================ strategies */

export type StandardFamily = "helvetica" | "times" | "courier";

export function familyFromBaseFont(baseFont: string): { family: StandardFamily; bold: boolean; italic: boolean } {
  const name = baseFont.replace(/^[A-Z]{6}\+/, "").toLowerCase();
  const family: StandardFamily = /times|roman|serif|georgia|garamond/.test(name)
    ? "times"
    : /courier|mono/.test(name)
      ? "courier"
      : "helvetica";
  return {
    family,
    bold: /bold|black|heavy|semibold|demibold/.test(name),
    italic: /italic|oblique/.test(name),
  };
}

export const STANDARD_FONT_NAMES: Record<StandardFamily, Record<string, string>> = {
  helvetica: { normal: "Helvetica", bold: "Helvetica-Bold", italic: "Helvetica-Oblique", bolditalic: "Helvetica-BoldOblique" },
  times: { normal: "Times-Roman", bold: "Times-Bold", italic: "Times-Italic", bolditalic: "Times-BoldItalic" },
  courier: { normal: "Courier", bold: "Courier-Bold", italic: "Courier-Oblique", bolditalic: "Courier-BoldOblique" },
};

export function standardFontName(family: StandardFamily, bold: boolean, italic: boolean): string {
  const key = bold && italic ? "bolditalic" : bold ? "bold" : italic ? "italic" : "normal";
  return STANDARD_FONT_NAMES[family][key];
}

/** Longest encodable prefix diagnostics for UI hints. */
export function firstUnencodable(text: string, encode: Map<string, number>): string | null {
  for (const ch of text) {
    if (ch.length !== 1 || !encode.has(ch)) return ch;
  }
  return null;
}

export function fontInplaceEligible(font: FontInfo | null): boolean {
  if (!font) return false;
  if (font.kind !== "simple") return false;
  const st = font.subtype;
  return st === "Type1" || st === "MMType1" || st === "TrueType";
}

/* ================================================================ edits */

export interface TextEdit {
  id: string;
  pageIndex: number; // 0-based source page
  runOrdinals: number[];
  substring?: { start: number; end: number };
  expectedText: string;
  newText: string;
  fontSize?: number;
  colorHex?: string;
  fontFamily?: StandardFamily;
  fontBold?: boolean;
  fontItalic?: boolean;
}

export interface TextInsertion {
  id: string;
  pageIndex: number;
  x: number; // PDF points (user space, bottom-left origin)
  y: number;
  text: string;
  fontSize: number;
  colorHex: string;
  fontFamily: StandardFamily;
  fontBold?: boolean;
  fontItalic?: boolean;
}

export type EditStrategy = "inplace" | "substitute" | "insert";

export interface AppliedEditReport {
  id: string;
  strategy: EditStrategy;
  pageIndex: number;
  /** Run ordinals in the OUTPUT document that now hold the new text. */
  outputRunOrdinals: number[];
}

interface PlannedOp {
  edit: TextEdit;
  strategy: Exclude<EditStrategy, "insert">;
  font: FontInfo | null;
  firstRun: PageRun;
}

function colorOpsText(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)} rg`;
}

function trackedColorOps(c: { r: number; g: number; b: number }): string {
  return `${c.r.toFixed(4)} ${c.g.toFixed(4)} ${c.b.toFixed(4)} rg`;
}

/** Append-block (Strategy B / insertion): q … BT … Tj … ET Q as bytes. */
function buildAppendBlock(opts: {
  resourceName: string;
  fontSize: number;
  colorOps: string;
  tm: Mat;
  lines: string[];
  encodedLines: Uint8Array[];
}): Uint8Array {
  const parts: Uint8Array[] = [];
  const enc = (s: string) => new TextEncoder().encode(s);
  // Force 100 Tz / 0 Ts: the Tm solve assumes them, and inherited
  // end-of-stream text state must not skew the appended block.
  parts.push(enc(`q ${opts.colorOps} BT /${opts.resourceName} ${opts.fontSize} Tf 100 Tz 0 Ts ${Math.max(opts.fontSize * 1.25, 1)} TL`));
  parts.push(serializeOp("Tm", matNums(opts.tm).map(numToken)));
  const lead = Math.max(opts.fontSize * 1.25, 1);
  void lead;
  opts.encodedLines.forEach((lineBytes, i) => {
    if (i > 0) parts.push(enc("T*"));
    parts.push(serializeOp("Tj", [stringToken(lineBytes)]));
  });
  parts.push(enc("ET Q"));
  return joinBytes(parts);
}

/**
 * Compute the Tm operand for an appended substitute block so the new
 * text renders exactly where the original run did (same rendering
 * matrix), given the CTM at the end of the stream. Returns null when
 * the math is impossible (singular matrices) — caller refuses.
 */
function substituteTm(run: PageRun, newFontSize: number, endCtm: Mat): Mat | null {
  const fsOld = run.fontSize > 0 ? run.fontSize : newFontSize;
  // Original rendering matrix: scale(fsOld × Tz, fsOld, rise) × Tm × CTM.
  // Rise (Ts) is not tracked separately; runs with rise are rare and the
  // verifier + preview expose any mismatch. Tz is folded in here.
  const trmOld: Mat = {
    a: fsOld * (run.horizScale / 100), b: 0, c: 0, d: fsOld, e: 0, f: 0,
  };
  const target = matMultiply(trmOld, run.matrix); // Trm_old (run.matrix = Tm × CTM)
  const invEnd = matInvert(endCtm);
  if (!invEnd) return null;
  const invScale = { a: 1 / newFontSize, b: 0, c: 0, d: 1 / newFontSize, e: 0, f: 0 };
  // Row-vector order: Trm = scale(fs) × Tm × CTM, so solving for Tm gives
  // Tm = scale(fs)⁻¹ × target × CTM⁻¹ (invScale FIRST, then target).
  return matMultiply(matMultiply(invScale, target), invEnd);
}

function insertionTm(x: number, y: number, fontSize: number, endCtm: Mat): Mat | null {
  const target: Mat = { a: fontSize, b: 0, c: 0, d: fontSize, e: x, f: y };
  const invEnd = matInvert(endCtm);
  if (!invEnd) return null;
  const invScale = { a: 1 / fontSize, b: 0, c: 0, d: 1 / fontSize, e: 0, f: 0 };
  // Same row-vector solve as substituteTm: invScale × target × CTM⁻¹.
  return matMultiply(matMultiply(invScale, target), invEnd);
}

/* ============================================================ public API */

/** Decode map for a standard (non-embedded) font name — used by tests/UI hints. */
export function winAnsiEncodeMap(): Map<string, number> {
  return reverseMap(WINANSI);
}

/**
 * Apply text edits + insertions to a PDF (given as bytes). Returns the
 * new bytes and a per-edit report. Throws PdfProcessingError with an
 * honest reason when an edit cannot be applied safely or verification
 * fails — callers must not download partial results.
 */
export async function applyTextEdits(
  sourceBytes: Uint8Array,
  edits: TextEdit[],
  insertions: TextInsertion[] = []
): Promise<{ bytes: Uint8Array; report: AppliedEditReport[] }> {
  const { PDFDocument, PDFName } = await import("pdf-lib");

  let doc;
  try {
    doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
  } catch {
    throw new PdfProcessingError("This PDF couldn’t be opened — it may be corrupt or password-protected.");
  }
  if (doc.isEncrypted) {
    throw new PdfProcessingError("This PDF is password-protected. Remove the password first, then edit its text.");
  }
  const pageCount = doc.getPageCount();
  for (const e of edits) {
    if (e.pageIndex < 0 || e.pageIndex >= pageCount) throw new PdfProcessingError(`Page ${e.pageIndex + 1} doesn’t exist in this document.`);
  }
  for (const ins of insertions) {
    if (ins.pageIndex < 0 || ins.pageIndex >= pageCount) throw new PdfProcessingError(`Page ${ins.pageIndex + 1} doesn’t exist in this document.`);
    if (!ins.text.trim()) throw new PdfProcessingError("Insertion text is empty.");
  }

  const pagesTouched = new Set<number>([...edits.map((e) => e.pageIndex), ...insertions.map((i) => i.pageIndex)]);
  const report: AppliedEditReport[] = [];
  const embedded = new Map<string, unknown>(); // standard font name -> PDFFont

  const embedStandard = async (name: string) => {
    if (!embedded.has(name)) {
      embedded.set(name, await doc.embedFont(name as never));
    }
    return embedded.get(name) as { ref: unknown };
  };

  // Validate no run ordinal is targeted twice on the same page.
  const seenRuns = new Set<string>();
  for (const e of edits) {
    for (const o of e.runOrdinals) {
      const key = `${e.pageIndex}:${o}`;
      if (seenRuns.has(key)) throw new PdfProcessingError("Two edits target the same text — remove one and try again.");
      seenRuns.add(key);
    }
  }

  for (const pageIndex of [...pagesTouched].sort((a, b) => a - b)) {
    const page = doc.getPage(pageIndex);
    const pageEdits = edits.filter((e) => e.pageIndex === pageIndex);
    const pageInsertions = insertions.filter((i) => i.pageIndex === pageIndex);

    const fonts = await buildPageFonts(doc, page);
    const decoded = await decodePageContents(doc, page);
    const segments = parseContentStream(decoded);
    const runs = walkRuns(segments, fonts);
    const endCtm = streamEndCtm(segments);
    const replacements = new Map<number, Uint8Array | null>();
    const appends: Uint8Array[] = [];
    const appendedRunStart = runs.length; // substitute/insert runs land after these

    /* ---- plan + apply edits on this page ---- */
    const plans: PlannedOp[] = [];
    for (const edit of pageEdits) {
      const targetRuns = edit.runOrdinals.map((o) => runs[o]).filter(Boolean);
      if (targetRuns.length !== edit.runOrdinals.length) {
        throw new PdfProcessingError("A text edit refers to text that no longer exists on this page — remove it from the edits list.");
      }
      const currentText = edit.substring && targetRuns.length === 1
        ? targetRuns[0].decoded.slice(edit.substring.start, edit.substring.end)
        : targetRuns.map((r) => r.decoded).join("");
      if (currentText !== edit.expectedText) {
        throw new PdfProcessingError(
          `“${truncate(edit.expectedText, 40)}” has changed on page ${pageIndex + 1} — remove that edit and re-select the text.`
        );
      }
      const font = targetRuns[0].font;
      const newText = edit.newText;
      let strategy: PlannedOp["strategy"] | null = null;
      if (edit.substring) {
        if (edit.fontSize !== undefined || edit.colorHex !== undefined) {
          throw new PdfProcessingError("Font size and colour can only change for a whole text run — this edit covers part of a run.");
        }
        if (fontInplaceEligible(font) && font && isEncodable(newText, font.encodeMap)) strategy = "inplace";
      } else if (fontInplaceEligible(font) && font && isEncodable(newText, font.encodeMap)) {
        strategy = "inplace";
      }
      if (!strategy) {
        // Substitute eligibility
        const probe = firstUnencodable(newText, winAnsiEncodeMap());
        if (probe !== null) {
          throw new PdfProcessingError(
            `The replacement text contains a character (“${probe}”) that can’t be embedded with the available fonts — simplify the text or remove this edit.`
          );
        }
        if (targetRuns.some((r) => r.renderMode !== 0)) {
          throw new PdfProcessingError("That text uses a special rendering mode (outline/clip/invisible) and can’t be safely replaced. In-place editing was not possible for its font.");
        }
        strategy = "substitute";
      }
      plans.push({ edit, strategy, font, firstRun: targetRuns[0] });
    }

    // (a) size overrides via Tf segment (inplace whole-run only, exclusive Tf)
    const tfRewrite = new Map<number, number>();
    for (const plan of plans) {
      const { edit, strategy, firstRun } = plan;
      if (strategy !== "inplace" || edit.fontSize === undefined) continue;
      const sameTf = runs.filter((r) => r.tfSegment === firstRun.tfSegment).length;
      if (sameTf !== 1) {
        throw new PdfProcessingError("Font size can only change when the line has its own font setting — this run shares one with other text.");
      }
      if (tfRewrite.has(firstRun.tfSegment)) {
        throw new PdfProcessingError("Two edits change the same font size — remove one and try again.");
      }
      tfRewrite.set(firstRun.tfSegment, edit.fontSize);
    }
    for (const [segIdx, size] of tfRewrite) {
      const seg = segments[segIdx];
      if (seg.kind !== "op" || seg.op !== "Tf") continue;
      const nameTok = seg.operands[0];
      if (nameTok && nameTok.t === "name") {
        replacements.set(segIdx, serializeOp("Tf", [nameToken(nameTok.name), numToken(size)]));
      }
    }

    // (b) per-edit segment changes
    let subOrdinal = appendedRunStart;
    for (const plan of plans) {
      const { edit, strategy, font, firstRun } = plan;
      const targetRuns = edit.runOrdinals.map((o) => runs[o]);
      if (strategy === "inplace") {
        const f = font!;
        if (edit.substring && targetRuns.length === 1) {
          replacements.set(
            firstRun.segmentIndex,
            rewriteSubstringInPlace(segments[firstRun.segmentIndex], firstRun, edit.substring, edit.newText, f)
          );
          report.push({ id: edit.id, strategy, pageIndex, outputRunOrdinals: [firstRun.ordinal] });
        } else {
          // First run gets the new text; later runs are blanked (ops preserved).
          const firstBytes = encodeWithMap(edit.newText, f.encodeMap)!;
          replacements.set(firstRun.segmentIndex, buildWholeOpReplacement(segments[firstRun.segmentIndex], firstRun, firstBytes, edit.colorHex));
          for (const extra of targetRuns.slice(1)) {
            replacements.set(extra.segmentIndex, buildBlankOpReplacement(segments[extra.segmentIndex], extra));
          }
          report.push({ id: edit.id, strategy, pageIndex, outputRunOrdinals: [firstRun.ordinal] });
        }
      } else {
        // substitute: drop original ops, append new block
        for (const r of targetRuns) replacements.set(r.segmentIndex, null);
        const fam = edit.fontFamily ?? familyFromBaseFont(firstRun.font?.baseFont ?? "").family;
        const bold = edit.fontBold ?? familyFromBaseFont(firstRun.font?.baseFont ?? "").bold;
        const ital = edit.fontItalic ?? familyFromBaseFont(firstRun.font?.baseFont ?? "").italic;
        const stdName = standardFontName(fam, bold, ital);
        const size = edit.fontSize ?? firstRun.fontSize;
        if (!(size > 0)) throw new PdfProcessingError("That text has no usable font size for replacement.");
        const tm = substituteTm(firstRun, size, endCtm);
        if (!tm) throw new PdfProcessingError("That text’s placement couldn’t be reproduced safely — edit not applied.");
        const color = edit.colorHex
          ? colorOpsText(edit.colorHex)
          : firstRun.fillColor
            ? trackedColorOps(firstRun.fillColor)
            : null;
        if (!color) throw new PdfProcessingError("That text’s colour couldn’t be detected for replacement — set a colour explicitly or remove this edit.");
        const resName = await ensureFontResource(doc, page, stdName, embedStandard);
        const lines = edit.newText.split("\n");
        const encMap = winAnsiEncodeMap();
        const encodedLines = lines.map((l) => encodeWithMap(l, encMap)!);
        appends.push(buildAppendBlock({ resourceName: resName, fontSize: size, colorOps: color, tm, lines, encodedLines }));
        const ords = lines.map((_, i) => subOrdinal + i);
        subOrdinal += lines.length;
        report.push({ id: edit.id, strategy, pageIndex, outputRunOrdinals: ords });
      }
    }

    // (c) insertions
    for (const ins of pageInsertions) {
      const stdName = standardFontName(ins.fontFamily, !!ins.fontBold, !!ins.fontItalic);
      const tm = insertionTm(ins.x, ins.y, ins.fontSize, endCtm);
      if (!tm) throw new PdfProcessingError("New text couldn’t be placed on this page safely.");
      const resName = await ensureFontResource(doc, page, stdName, embedStandard);
      const lines = ins.text.split("\n");
      const encMap = winAnsiEncodeMap();
      const encodedLines: Uint8Array[] = [];
      for (const l of lines) {
        const enc = encodeWithMap(l, encMap);
        if (!enc) {
          const bad = firstUnencodable(l, encMap);
          throw new PdfProcessingError(`Inserted text contains a character (“${bad ?? "?"}”) that can’t be embedded with the available fonts.`);
        }
        encodedLines.push(enc);
      }
      appends.push(buildAppendBlock({ resourceName: resName, fontSize: ins.fontSize, colorOps: colorOpsText(ins.colorHex), tm, lines, encodedLines }));
      const ords = lines.map((_, i) => subOrdinal + i);
      subOrdinal += lines.length;
      report.push({ id: ins.id, strategy: "insert", pageIndex, outputRunOrdinals: ords });
    }

    if (replacements.size || appends.length) {
      const rebuilt = rebuildStream(decoded, segments, replacements);
      const finalBytes = appends.length ? joinBytes([rebuilt, ...appends]) : rebuilt;
      const streamRef = doc.context.register(doc.context.flateStream(finalBytes));
      page.node.set(PDFName.of("Contents"), streamRef);
    }
  }

  const outBytes = await doc.save({ useObjectStreams: true });

  // Verification gate: reopen, compare structure + text.
  const problems = await verifyTextEdits(sourceBytes, outBytes, edits, insertions, report);
  if (problems.length) {
    throw new PdfProcessingError(`The edited PDF didn’t verify (${problems[0]}) — nothing was downloaded.`);
  }
  return { bytes: outBytes, report };
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

/** Whole-op in-place replacement preserving operator semantics. */
function buildWholeOpReplacement(seg: Segment, run: PageRun, newBytes: Uint8Array, colorHex?: string): Uint8Array {
  if (seg.kind !== "op") return serializeOp("Tj", [stringToken(newBytes)]);
  const strTok = stringToken(newBytes);
  let core: Uint8Array;
  if (run.op === "'") {
    core = joinBytes([serializeOp("T*", []), serializeOp("Tj", [strTok])]);
  } else if (run.op === '"') {
    const aw = seg.operands[0] ?? numToken(0);
    const ac = seg.operands[1] ?? numToken(0);
    core = joinBytes([serializeOp("Tw", [aw]), serializeOp("Tc", [ac]), serializeOp("T*", []), serializeOp("Tj", [strTok])]);
  } else {
    core = serializeOp("Tj", [strTok]);
  }
  if (colorHex) {
    return joinBytes([new TextEncoder().encode(`q ${colorOpsText(colorHex)}`), core, new TextEncoder().encode("Q")]);
  }
  return core;
}

/** Blank a run's text while preserving its operator's positioning semantics. */
function buildBlankOpReplacement(seg: Segment, run: PageRun): Uint8Array {
  if (seg.kind !== "op") return serializeOp("Tj", [stringToken(new Uint8Array(0))]);
  const empty = stringToken(new Uint8Array(0));
  if (run.op === '"') {
    const aw = seg.operands[0] ?? numToken(0);
    const ac = seg.operands[1] ?? numToken(0);
    return serializeOp('"', [aw, ac, empty]);
  }
  return serializeOp(run.op === "TJ" ? "Tj" : run.op, [empty]);
}

/**
 * Byte-range surgery inside one show op (Tj/TJ/'/") for substring edits.
 * Works at single-byte boundaries of the font encoding; TJ element
 * boundaries inside the replaced range are merged (kerning inside the
 * replaced span is dropped — disclosed by the preview).
 */
function rewriteSubstringInPlace(
  seg: Segment,
  run: PageRun,
  sub: { start: number; end: number },
  newText: string,
  font: FontInfo
): Uint8Array {
  if (seg.kind !== "op") throw new PdfProcessingError("Couldn’t rewrite that text safely.");
  const newBytes = encodeWithMap(newText, font.encodeMap);
  if (!newBytes) throw new PdfProcessingError("The replacement contains characters this font can’t encode.");

  // Map decoded-char offsets to byte offsets for the whole run bytes.
  // (Single-byte fonts: 1 byte per glyph piece; pieces may decode to a
  // multi-char string like a ligature — boundaries inside a piece are
  // refused by the caller alignment, and re-checked here.)
  const charToByte: number[] = [0];
  {
    let units = 0;
    for (let i = 0; i < run.bytes.length; i++) {
      const piece = font.decodeMap.get(run.bytes[i]) ?? "\uFFFD";
      units += piece.length;
      charToByte.push(i + 1);
      void units;
    }
  }
  const byteStart = charBoundaryByte(run, font, sub.start);
  const byteEnd = charBoundaryByte(run, font, sub.end);
  if (byteStart === null || byteEnd === null) {
    throw new PdfProcessingError("That edit would split a combined glyph — edit the whole run instead.");
  }
  const merged = new Uint8Array(byteStart + newBytes.length + (run.bytes.length - byteEnd));
  merged.set(run.bytes.subarray(0, byteStart));
  merged.set(newBytes, byteStart);
  merged.set(run.bytes.subarray(byteEnd), byteStart + newBytes.length);

  if (run.op !== "TJ") {
    const strTok = stringToken(merged);
    if (run.op === "'") return joinBytes([serializeOp("T*", []), serializeOp("Tj", [strTok])]);
    if (run.op === '"') {
      const aw = seg.operands[0] ?? numToken(0);
      const ac = seg.operands[1] ?? numToken(0);
      return joinBytes([serializeOp("Tw", [aw]), serializeOp("Tc", [ac]), serializeOp("T*", []), serializeOp("Tj", [strTok])]);
    }
    return serializeOp("Tj", [strTok]);
  }
  // TJ: rebuild elements — keep untouched elements, splice the merged string
  // in place of the first overlapped element, drop overlapped middles.
  const arrTok = seg.operands[0];
  if (!arrTok || arrTok.t !== "array") throw new PdfProcessingError("Couldn’t rewrite that text safely.");
  const outItems: Token[] = [];
  let inserted = false;
  let elemIdx = 0;
  for (const el of arrTok.items) {
    if (el.t === "string") {
      const elByteStart = run.tjElementByteStarts[elemIdx];
      const elByteEnd = elByteStart + el.bytes.length;
      elemIdx++;
      if (elByteEnd <= byteStart || elByteStart >= byteEnd) {
        outItems.push(el);
        continue;
      }
      if (!inserted) {
        const pre = el.bytes.subarray(0, Math.max(0, byteStart - elByteStart));
        const suf = el.bytes.subarray(Math.min(el.bytes.length, Math.max(0, byteEnd - elByteStart)));
        const mergedEl = new Uint8Array(pre.length + newBytes.length + suf.length);
        mergedEl.set(pre);
        mergedEl.set(newBytes, pre.length);
        mergedEl.set(suf, pre.length + newBytes.length);
        outItems.push(stringToken(mergedEl));
        inserted = true;
      }
      // subsequent overlapped elements are dropped (merged above)
      continue;
    }
    outItems.push(el);
  }
  if (!inserted) throw new PdfProcessingError("Couldn’t rewrite that text safely.");
  return serializeOp("TJ", [{ t: "array", items: outItems }]);
}

/** Decoded char offset -> byte offset, or null when inside a multi-char piece. */
function charBoundaryByte(run: PageRun, font: FontInfo, charOffset: number): number | null {
  let chars = 0;
  for (let i = 0; i <= run.bytes.length; i++) {
    if (chars === charOffset) return i;
    if (i === run.bytes.length) break;
    const piece = font.decodeMap.get(run.bytes[i]) ?? "\uFFFD";
    if (chars < charOffset && charOffset < chars + piece.length) return null;
    chars += piece.length;
  }
  return chars === charOffset ? run.bytes.length : null;
}

/* -------------------------------------------------------- pdf-lib glue */

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyObj = any;

async function pdfLib() {
  return import("pdf-lib");
}

/** Build FontInfo per resource name for one page. */
async function buildPageFonts(doc: AnyObj, page: AnyObj): Promise<Map<string, FontInfo>> {
  const { PDFName, PDFArray, PDFDict, PDFHexString, PDFString, decodePDFRawStream } = await pdfLib();
  const out = new Map<string, FontInfo>();
  const resources = page.node.Resources();
  if (!resources) return out;
  const fontDictRaw = resources.get(PDFName.of("Font"));
  if (!fontDictRaw) return out;
  const fontDict = doc.context.lookup(fontDictRaw);
  if (!(fontDict instanceof PDFDict)) return out;

  const entries = [...fontDict.entries()];
  for (const [nameObj, ref] of entries) {
    const resName = (nameObj as AnyObj).decodeText();
    const fontObj = doc.context.lookup(ref);
    if (!(fontObj instanceof PDFDict)) continue;
    const subtype = String((fontObj.get(PDFName.of("Subtype")) as AnyObj)?.decodeText?.() ?? "");
    const baseFont = String((fontObj.get(PDFName.of("BaseFont")) as AnyObj)?.decodeText?.() ?? "");
    const kind: FontInfo["kind"] = subtype === "Type0" ? "cid" : subtype === "Type3" ? "type3" : "simple";

    // ToUnicode CMap (if present)
    let toUnicode: Map<number, string> | null = null;
    const tuRef = fontObj.get(PDFName.of("ToUnicode"));
    if (tuRef) {
      try {
        const tuStream = doc.context.lookup(tuRef);
        const tuBytes = decodePDFRawStream(tuStream).decode();
        toUnicode = parseToUnicodeCMap(new TextDecoder("latin1").decode(tuBytes));
      } catch {
        toUnicode = null;
      }
    }

    let decodeMap: Map<number, string>;
    let encodeMap: Map<string, number>;
    if (kind === "cid") {
      decodeMap = toUnicode ?? new Map();
      encodeMap = new Map();
    } else {
      // Base encoding
      let base = new Map<number, string>(WINANSI);
      let differences: Array<[number, string]> = [];
      const encObj = fontObj.get(PDFName.of("Encoding"));
      const encResolved = encObj ? doc.context.lookup(encObj) : undefined;
      const applyEncodingName = (n: string) => {
        if (n === "WinAnsiEncoding") base = new Map(WINANSI);
        else if (n === "StandardEncoding") base = new Map(STDENC);
        else if (n === "MacRomanEncoding") {
          base = new Map<number, string>();
          for (let i = 0; i < 256; i++) base.set(i, i < 128 ? String.fromCharCode(i) : "\uFFFD");
        }
      };
      if (encResolved && encResolved instanceof PDFName) {
        applyEncodingName(encResolved.decodeText());
      } else if (encResolved instanceof PDFDict) {
        const baseName = encResolved.get(PDFName.of("BaseEncoding"));
        if (baseName) applyEncodingName((doc.context.lookup(baseName) as AnyObj)?.decodeText?.() ?? "");
        const diffs = encResolved.get(PDFName.of("Differences"));
        const diffArr = diffs ? doc.context.lookup(diffs) : undefined;
        if (diffArr instanceof PDFArray) {
          let code = -1;
          for (const item of diffArr.asArray()) {
            const resolved = doc.context.lookup(item);
            if (typeof resolved?.asNumber === "function") {
              code = resolved.asNumber();
            } else if (code >= 0 && typeof resolved?.decodeText === "function") {
              differences.push([code, resolved.decodeText()]);
              code++;
            }
          }
        }
      }
      decodeMap = new Map(base);
      for (const [code, glyph] of differences) {
        const uni = glyphNameToUnicode(glyph);
        decodeMap.set(code, uni ?? "\uFFFD");
      }
      if (toUnicode && toUnicode.size) {
        // ToUnicode is authoritative for the glyphs it lists.
        for (const [code, uni] of toUnicode) decodeMap.set(code, uni);
      }
      encodeMap = toUnicode && toUnicode.size ? reverseMap(toUnicode) : reverseMap(decodeMap);
      // If ToUnicode exists but lacks a char the encoding has, allow encoding
      // fallback only when the byte's glyph is actually present — ToUnicode
      // presence means subsetting, so trust it strictly (no fallback).
    }

    // Widths
    const widths = new Map<number, number>();
    let missingWidths = false;
    const readWidths = (dict: AnyObj, codeIsTwoByte: boolean) => {
      const wArr = dict?.get?.(PDFName.of("Widths"));
      const first = dict?.get?.(PDFName.of("FirstChar"));
      const arr = wArr ? doc.context.lookup(wArr) : undefined;
      const firstNum = first ? (doc.context.lookup(first) as AnyObj)?.asNumber?.() : undefined;
      if (arr instanceof PDFArray && typeof firstNum === "number") {
        if (codeIsTwoByte) {
          // CID widths come via /W + /DW on the CIDFont (handled below)
        } else {
          arr.asArray().forEach((wObj: AnyObj, i: number) => {
            const w = (doc.context.lookup(wObj) as AnyObj)?.asNumber?.();
            if (typeof w === "number") widths.set(firstNum + i, w);
          });
        }
      } else if (!codeIsTwoByte) {
        missingWidths = true;
      }
    };
    if (kind === "cid") {
      const descendants = fontObj.get(PDFName.of("DescendantFonts"));
      const descArr = descendants ? doc.context.lookup(descendants) : undefined;
      const cidFont = descArr instanceof PDFArray ? doc.context.lookup(descArr.get(0)) : undefined;
      if (cidFont instanceof PDFDict) {
        const dw = (cidFont.get(PDFName.of("DW")) as AnyObj)?.asNumber?.() ?? 1000;
        // /W entries: c [w...] | cfirst clast w
        const wArray = cidFont.get(PDFName.of("W"));
        const wResolved = wArray ? doc.context.lookup(wArray) : undefined;
        const allCodes = new Set<number>(decodeMap.keys());
        if (wResolved instanceof PDFArray) {
          const items = wResolved.asArray().map((o: AnyObj) => doc.context.lookup(o));
          let i = 0;
          while (i < items.length) {
            const c = (items[i] as AnyObj)?.asNumber?.();
            if (typeof c !== "number") { i++; continue; }
            const next = items[i + 1];
            if (next instanceof PDFArray) {
              next.asArray().forEach((wo: AnyObj, k: number) => {
                const w = (doc.context.lookup(wo) as AnyObj)?.asNumber?.();
                if (typeof w === "number") widths.set(c + k, w);
              });
              i += 2;
            } else {
              const last = (items[i + 1] as AnyObj)?.asNumber?.();
              const w = (items[i + 2] as AnyObj)?.asNumber?.();
              if (typeof last === "number" && typeof w === "number") {
                for (let code = c; code <= last; code++) widths.set(code, w);
                i += 3;
              } else i++;
            }
          }
        }
        for (const code of allCodes) if (!widths.has(code)) widths.set(code, dw);
      } else {
        missingWidths = true;
      }
    } else {
      readWidths(fontObj, false);
    }

    out.set(resName, {
      resName,
      baseFont,
      subtype,
      kind,
      decodeMap,
      encodeMap,
      hasToUnicode: !!toUnicode,
      widths,
      missingWidths,
    });
  }
  return out;
}

async function decodePageContents(doc: AnyObj, page: AnyObj): Promise<Uint8Array> {
  const { PDFName, PDFArray, decodePDFRawStream } = await pdfLib();
  const contents = page.node.get(PDFName.of("Contents"));
  if (!contents) return new Uint8Array(0);
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents];
  const parts: Uint8Array[] = [];
  for (const r of refs) {
    const stream = doc.context.lookup(r);
    try {
      parts.push(decodePDFRawStream(stream).decode());
      parts.push(new Uint8Array([0x0a]));
    } catch {
      // skip undecodable stream (verification + UI will surface absence)
    }
  }
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

async function ensureFontResource(
  doc: AnyObj,
  page: AnyObj,
  stdName: string,
  embedStandard: (name: string) => Promise<{ ref: unknown }>
): Promise<string> {
  const { PDFName, PDFDict } = await pdfLib();
  const font = await embedStandard(stdName);
  let resources = page.node.Resources();
  if (!resources) {
    resources = doc.context.obj({}) as AnyObj;
    page.node.set(PDFName.of("Resources"), resources);
  }
  let fontDict = resources.get(PDFName.of("Font"));
  const resolved = fontDict ? doc.context.lookup(fontDict) : undefined;
  if (!(resolved instanceof PDFDict)) {
    fontDict = doc.context.obj({});
    resources.set(PDFName.of("Font"), fontDict);
  }
  const dict = doc.context.lookup(fontDict) as AnyObj;
  const existing = new Set<string>();
  for (const [k] of dict.entries()) existing.add((k as AnyObj).decodeText());
  let idx = 0;
  while (existing.has(`FFTE${idx}`)) idx++;
  const name = `FFTE${idx}`;
  dict.set(PDFName.of(name), font.ref);
  return name;
}

/**
 * Verify an edited PDF against its source: page count + dimensions
 * unchanged, every edit's new text present and replaced text absent.
 * Returns a list of problems (empty = verified).
 */
export async function verifyTextEdits(
  sourceBytes: Uint8Array,
  outBytes: Uint8Array,
  edits: TextEdit[],
  insertions: TextInsertion[],
  report: AppliedEditReport[]
): Promise<string[]> {
  const problems: string[] = [];
  const { PDFDocument } = await pdfLib();
  let src: AnyObj, out: AnyObj;
  try {
    src = await PDFDocument.load(sourceBytes);
    out = await PDFDocument.load(outBytes);
  } catch {
    return ["the edited PDF couldn’t be reopened"];
  }
  if (out.getPageCount() !== src.getPageCount()) {
    problems.push(`page count changed (${src.getPageCount()} → ${out.getPageCount()})`);
    return problems;
  }
  for (let i = 0; i < src.getPageCount(); i++) {
    const a = src.getPage(i).getSize();
    const b = out.getPage(i).getSize();
    if (Math.abs(a.width - b.width) > 0.01 || Math.abs(a.height - b.height) > 0.01) {
      problems.push(`page ${i + 1} dimensions changed`);
    }
  }
  const winEnc = winAnsiEncodeMap();
  const byId = new Map(report.map((r) => [r.id, r]));
  const decodeOutPage = async (pageIndex: number): Promise<string[]> => {
    const page = out.getPage(pageIndex);
    const fonts = await buildPageFonts(out, page);
      const bytes = await decodePageContents(out, page);
    const runs = walkRuns(parseContentStream(bytes), fonts);
    return runs.map((r) => r.decoded);
  };
  const cache = new Map<number, string[]>();
  const pageTexts = async (p: number) => {
    if (!cache.has(p)) cache.set(p, await decodeOutPage(p));
    return cache.get(p)!;
  };
  for (const edit of edits) {
    const rep = byId.get(edit.id);
    const texts = await pageTexts(edit.pageIndex);
    const joined = texts.join("\n");
    if (edit.newText && !joined.includes(edit.newText)) {
      problems.push(`replacement text not found on page ${edit.pageIndex + 1}`);
    }
    if (rep?.strategy === "substitute" || (rep?.strategy === "inplace" && !edit.substring)) {
      if (edit.newText !== edit.expectedText && joined.includes(edit.expectedText) && edit.expectedText.trim()) {
        // Whole-run replacements must have removed the original run text.
        // (Substring edits legitimately keep surrounding text.)
        if (!edits.some((e) => e !== edit && e.pageIndex === edit.pageIndex && e.newText === edit.expectedText)) {
          problems.push(`original text still present on page ${edit.pageIndex + 1}`);
        }
      }
    }
    void winEnc;
  }
  for (const ins of insertions) {
    const texts = await pageTexts(ins.pageIndex);
    if (!texts.join("\n").includes(ins.text)) {
      problems.push(`inserted text not found on page ${ins.pageIndex + 1}`);
    }
  }
  return problems;
}

/** Extract runs for one page (UI model + tests). */
export async function listPageRuns(
  sourceBytes: Uint8Array,
  pageIndex: number
): Promise<{ runs: PageRun[]; fonts: Map<string, FontInfo> }> {
  const { PDFDocument } = await pdfLib();
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
  if (doc.isEncrypted) throw new PdfProcessingError("This PDF is password-protected.");
  if (pageIndex < 0 || pageIndex >= doc.getPageCount()) {
    throw new PdfProcessingError(`Page ${pageIndex + 1} doesn’t exist in this document.`);
  }
  const page = doc.getPage(pageIndex);
  const fonts = await buildPageFonts(doc, page);
  const bytes = await decodePageContents(doc, page);
  const runs = walkRuns(parseContentStream(bytes), fonts);
  return { runs, fonts };
}

/** Document page count + sizes (for UI/verification). */
export async function pdfPageSizes(sourceBytes: Uint8Array): Promise<Array<{ width: number; height: number }>> {
  const { PDFDocument } = await pdfLib();
  const doc = await PDFDocument.load(sourceBytes, { ignoreEncryption: false });
  const out: Array<{ width: number; height: number }> = [];
  for (let i = 0; i < doc.getPageCount(); i++) out.push(doc.getPage(i).getSize());
  return out;
}
