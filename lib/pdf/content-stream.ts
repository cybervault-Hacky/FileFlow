/**
 * Minimal PDF content-stream tokenizer/serializer.
 *
 * The stream is partitioned into contiguous segments (operators with
 * their operands, inline images, and raw whitespace/comment spans).
 * Untouched segments are re-emitted byte-for-byte from the original
 * slice, so only operators the caller intentionally rewrites can ever
 * change — everything else (including binary inline-image data) is
 * preserved exactly. This is the foundation for genuine in-place text
 * replacement: old glyphs are removed from the stream itself, never
 * painted over.
 *
 * Inline images (BI … ID … EI) are captured as one opaque segment.
 * The EI terminator is found with the standard heuristic (whitespace
 * + "EI" + whitespace/delimiter). Callers MUST verify the rewritten
 * document by re-parsing before reporting success (see text-edit.ts),
 * which protects against any tokenizer edge case.
 */

export type Token =
  | { t: "number"; value: number; raw: string }
  | { t: "name"; name: string; raw: string }
  | { t: "string"; bytes: Uint8Array }
  | { t: "array"; items: Token[] }
  | { t: "dict" }
  | { t: "bool"; value: boolean }
  | { t: "null" };

export type Segment =
  | { kind: "op"; op: string; operands: Token[]; start: number; end: number }
  | { kind: "inline-image"; start: number; end: number }
  | { kind: "raw"; start: number; end: number };

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
const isWs = (b: number) => WS.has(b);
const isDelim = (b: number) => DELIM.has(b);
const isDigit = (b: number) => b >= 0x30 && b <= 0x39;

function skipWsAndComments(bytes: Uint8Array, i: number): number {
  const n = bytes.length;
  while (i < n) {
    const b = bytes[i];
    if (isWs(b)) {
      i++;
      continue;
    }
    if (b === 0x25) {
      // % comment to end of line
      while (i < n && bytes[i] !== 0x0a && bytes[i] !== 0x0d) i++;
      continue;
    }
    break;
  }
  return i;
}

/** Read a bare keyword (operator or boolean/null literal) at i. */
function readWord(bytes: Uint8Array, i: number): { word: string; end: number } {
  const n = bytes.length;
  let j = i;
  while (j < n && !isWs(bytes[j]) && !isDelim(bytes[j])) j++;
  return { word: new TextDecoder("latin1").decode(bytes.subarray(i, j)), end: j };
}

function decodeName(raw: string): string {
  // raw excludes the leading '/'; resolve #xx escapes.
  return raw.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) =>
    String.fromCharCode(parseInt(h, 16))
  );
}

/** Parse a literal string starting at bytes[i] === '('. Returns decoded bytes + end pos (after ')'). */
function parseLiteralString(bytes: Uint8Array, i: number): { out: Uint8Array; end: number } {
  const out: number[] = [];
  let depth = 1;
  let j = i + 1;
  const n = bytes.length;
  while (j < n && depth > 0) {
    const b = bytes[j];
    if (b === 0x5c) {
      // backslash escape
      const c = bytes[j + 1];
      if (c === undefined) break;
      if (c === 0x6e) out.push(0x0a);
      else if (c === 0x72) out.push(0x0d);
      else if (c === 0x74) out.push(0x09);
      else if (c === 0x62) out.push(0x08);
      else if (c === 0x66) out.push(0x0c);
      else if (c === 0x28 || c === 0x29 || c === 0x5c) out.push(c);
      else if (c === 0x0d) {
        // line continuation; swallow following \n too
        if (bytes[j + 2] === 0x0a) j++;
      } else if (c === 0x0a) {
        // line continuation
      } else if (c >= 0x30 && c <= 0x37) {
        let val = c - 0x30;
        let k = j + 2;
        for (let m = 0; m < 2 && bytes[k] >= 0x30 && bytes[k] <= 0x37; m++) {
          val = val * 8 + (bytes[k] - 0x30);
          k++;
        }
        out.push(val & 0xff);
        // Back up so the shared `j += 2` lands just past the last digit:
        // k points one past the last consumed digit; the first digit is at
        // j+1, so j = k-2 makes j+2 == k. (Previously j = k-1 double-
        // advanced and swallowed the character after the escape.)
        j = k - 2;
      } else {
        out.push(c);
      }
      j += 2;
      continue;
    }
    if (b === 0x28) depth++;
    else if (b === 0x29) {
      depth--;
      if (depth === 0) {
        j++;
        break;
      }
    }
    out.push(b);
    j++;
  }
  return { out: Uint8Array.from(out), end: j };
}

/** Parse a hex string starting at bytes[i] === '<' (single). */
function parseHexString(bytes: Uint8Array, i: number): { out: Uint8Array; end: number } {
  const digits: number[] = [];
  let j = i + 1;
  const n = bytes.length;
  while (j < n && bytes[j] !== 0x3e) {
    const b = bytes[j];
    if (isDigit(b)) digits.push(b - 0x30);
    else if (b >= 0x41 && b <= 0x46) digits.push(b - 0x41 + 10);
    else if (b >= 0x61 && b <= 0x66) digits.push(b - 0x61 + 10);
    j++;
  }
  const out: number[] = [];
  for (let k = 0; k < digits.length; k += 2) {
    out.push((digits[k] << 4) | (digits[k + 1] ?? 0));
  }
  return { out: Uint8Array.from(out), end: Math.min(j + 1, n) };
}

type OperandResult = { token: Token; end: number } | { token: null; end: number };

/** Parse one operand at i (after ws). Returns token=null at ']' or a keyword stop. */
function parseOperand(bytes: Uint8Array, i: number): OperandResult {
  const n = bytes.length;
  if (i >= n) return { token: null, end: i };
  const b = bytes[i];
  // array
  if (b === 0x5b) {
    const items: Token[] = [];
    let j = i + 1;
    for (;;) {
      j = skipWsAndComments(bytes, j);
      if (j >= n) break;
      if (bytes[j] === 0x5d) {
        j++;
        break;
      }
      const r = parseOperand(bytes, j);
      if (r.token) items.push(r.token);
      if (r.end === j) break; // defensive: never stall
      j = r.end;
    }
    return { token: { t: "array", items }, end: j };
  }
  // dict << >> — opaque, skip balanced (strings consumed atomically)
  if (b === 0x3c && bytes[i + 1] === 0x3c) {
    let depth = 1;
    let j = i + 2;
    while (j < n && depth > 0) {
      j = skipWsAndComments(bytes, j);
      if (j >= n) break;
      if (bytes[j] === 0x28) {
        j = parseLiteralString(bytes, j).end;
        continue;
      }
      if (bytes[j] === 0x3c && bytes[j + 1] === 0x3c) {
        depth++;
        j += 2;
        continue;
      }
      if (bytes[j] === 0x3e && bytes[j + 1] === 0x3e) {
        depth--;
        j += 2;
        continue;
      }
      j++;
    }
    return { token: { t: "dict" }, end: j };
  }
  // hex string
  if (b === 0x3c) {
    const r = parseHexString(bytes, i);
    return { token: { t: "string", bytes: r.out }, end: r.end };
  }
  // literal string
  if (b === 0x28) {
    const r = parseLiteralString(bytes, i);
    return { token: { t: "string", bytes: r.out }, end: r.end };
  }
  // name
  if (b === 0x2f) {
    let j = i + 1;
    while (j < n && !isWs(bytes[j]) && !isDelim(bytes[j])) j++;
    const raw = new TextDecoder("latin1").decode(bytes.subarray(i, j));
    return { token: { t: "name", name: decodeName(raw.slice(1)), raw }, end: j };
  }
  // number?
  if (isDigit(b) || b === 0x2b || b === 0x2d || b === 0x2e) {
    let j = i;
    if (bytes[j] === 0x2b || bytes[j] === 0x2d) j++;
    let sawDigit = false;
    while (j < n && (isDigit(bytes[j]) || bytes[j] === 0x2e)) {
      if (isDigit(bytes[j])) sawDigit = true;
      j++;
    }
    if (sawDigit) {
      const raw = new TextDecoder("latin1").decode(bytes.subarray(i, j));
      return { token: { t: "number", value: parseFloat(raw), raw }, end: j };
    }
  }
  // keyword: booleans/null are operands; anything else is an operator stop
  const { word, end } = readWord(bytes, i);
  if (word === "true") return { token: { t: "bool", value: true }, end };
  if (word === "false") return { token: { t: "bool", value: false }, end };
  if (word === "null") return { token: { t: "null" }, end };
  return { token: null, end: i };
}

/** Find the EI terminator of inline-image data starting search at `from`. */
function findInlineImageEnd(bytes: Uint8Array, from: number): number {
  const n = bytes.length;
  for (let i = from; i + 1 < n; i++) {
    if (
      isWs(bytes[i]) &&
      bytes[i + 1] === 0x45 && // E
      bytes[i + 2] === 0x49 && // I
      (i + 3 >= n || isWs(bytes[i + 3]) || isDelim(bytes[i + 3]))
    ) {
      return i + 3;
    }
  }
  return n;
}

/**
 * Partition a decoded content stream into segments. The segments tile
 * the input exactly: concatenating bytes[start..end] over all segments
 * reproduces the input.
 */
export function parseContentStream(bytes: Uint8Array): Segment[] {
  const segments: Segment[] = [];
  const n = bytes.length;
  let pos = 0;
  while (pos < n) {
    const segStart = pos;
    let i = skipWsAndComments(bytes, pos);
    if (i >= n) {
      if (segStart < n) segments.push({ kind: "raw", start: segStart, end: n });
      break;
    }
    const operands: Token[] = [];
    let op: string | null = null;
    let cursor = i;
    let guard = 0;
    while (cursor < n && guard++ < 10000) {
      cursor = skipWsAndComments(bytes, cursor);
      if (cursor >= n) break;
      const b = bytes[cursor];
      // Operators made of single punctuation chars
      if (b === 0x27 || b === 0x22) {
        // ' or "
        op = String.fromCharCode(b);
        cursor++;
        break;
      }
      if (b === 0x5d) {
        // stray ']' — consume as raw to guarantee progress
        cursor++;
        continue;
      }
      const r = parseOperand(bytes, cursor);
      if (r.token) {
        operands.push(r.token);
        cursor = r.end;
        continue;
      }
      // keyword at cursor
      const { word, end } = readWord(bytes, cursor);
      if (!word) {
        cursor++;
        continue;
      }
      if (word === "BI") {
        // Inline image: operands (key/value) until ID, then binary to EI.
        let j = end;
        let foundId = false;
        let g2 = 0;
        while (j < n && g2++ < 10000) {
          j = skipWsAndComments(bytes, j);
          if (j >= n) break;
          const rr = parseOperand(bytes, j);
          if (rr.token) {
            j = rr.end;
            continue;
          }
          const w2 = readWord(bytes, j);
          if (w2.word === "ID") {
            foundId = true;
            j = w2.end;
            break;
          }
          if (!w2.word) {
            j++;
            continue;
          }
          j = w2.end;
        }
        if (!foundId) {
          // Malformed inline image — treat consumed span as raw.
          segments.push({ kind: "raw", start: segStart, end: j });
          pos = j;
          cursor = j;
          op = "__raw__";
          break;
        }
        // Data starts after exactly one whitespace (CRLF counts as one).
        if (bytes[j] === 0x0d && bytes[j + 1] === 0x0a) j += 2;
        else if (j < n && isWs(bytes[j])) j += 1;
        const dataEnd = findInlineImageEnd(bytes, j);
        segments.push({ kind: "inline-image", start: segStart, end: dataEnd });
        pos = dataEnd;
        cursor = dataEnd;
        op = "__inline__";
        break;
      }
      op = word;
      cursor = end;
      break;
    }
    if (op === "__inline__" || op === "__raw__") {
      continue; // segment already pushed; pos already advanced
    }
    if (op === null) {
      // Ran out of input mid-operands: keep remainder raw.
      segments.push({ kind: "raw", start: segStart, end: n });
      break;
    }
    segments.push({ kind: "op", op, operands, start: segStart, end: cursor });
    pos = cursor;
  }
  return segments;
}

/* ---------------- serialization (modified/new ops only) ---------------- */

export function formatPdfNumber(v: number): string {
  if (!Number.isFinite(v)) return "0";
  let s = v.toFixed(4);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

function escapeName(name: string): string {
  let out = "/";
  for (let k = 0; k < name.length; k++) {
    const c = name.charCodeAt(k);
    const ch = name[k];
    if (c < 0x21 || c > 0x7e || DELIM.has(c) || ch === "#") {
      out += "#" + c.toString(16).toUpperCase().padStart(2, "0");
    } else {
      out += ch;
    }
  }
  return out;
}

export function serializeToken(tok: Token): string {
  switch (tok.t) {
    case "number":
      return tok.raw && Number.isFinite(tok.value) ? tok.raw : formatPdfNumber(tok.value);
    case "name":
      return tok.raw || escapeName(tok.name);
    case "string": {
      let hex = "";
      for (const b of tok.bytes) hex += b.toString(16).toUpperCase().padStart(2, "0");
      return `<${hex}>`;
    }
    case "array":
      return `[${tok.items.map(serializeToken).join(" ")}]`;
    case "dict":
      return "<<>>";
    case "bool":
      return tok.value ? "true" : "false";
    case "null":
      return "null";
  }
}

/** Serialize a (modified or new) operator with its operands. */
export function serializeOp(op: string, operands: Token[]): Uint8Array {
  const text = [...operands.map(serializeToken), op].join(" ");
  return new TextEncoder().encode(text);
}

export function numToken(value: number): Token {
  return { t: "number", value, raw: "" };
}
export function nameToken(name: string): Token {
  return { t: "name", name, raw: "" };
}
export function stringToken(bytes: Uint8Array): Token {
  return { t: "string", bytes };
}

/**
 * Rebuild a stream from segments. `replacements` maps segment index to
 * replacement bytes (Uint8Array) or null (drop segment). Untouched
 * segments are copied verbatim from `source`.
 */
export function rebuildStream(
  source: Uint8Array,
  segments: Segment[],
  replacements: Map<number, Uint8Array | null>
): Uint8Array {
  const parts: Uint8Array[] = [];
  segments.forEach((seg, idx) => {
    if (replacements.has(idx)) {
      const r = replacements.get(idx);
      if (r != null) parts.push(r);
    } else {
      parts.push(source.subarray(seg.start, seg.end));
    }
  });
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/** Concatenate byte chunks with '\n' separators (for appended ops). */
export function joinBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((a, p) => a + p.length + 1, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of chunks) {
    out.set(p, off);
    off += p.length;
    out[off++] = 0x0a;
  }
  return out;
}
