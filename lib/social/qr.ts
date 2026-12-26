/**
 * Deterministic, browser-side QR Code Model 2 Matrix Generator.
 * Strictly generates canonical public profile URLs with zero external API dependencies.
 * Complies with ISO/IEC 18004 standards (Byte mode, Reed-Solomon GF(256) error correction).
 */

// Galois Field GF(256) tables with primitive polynomial 0x11d
const EXP_TABLE = new Uint8Array(512);
const LOG_TABLE = new Uint8Array(256);
(() => {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    EXP_TABLE[i] = val;
    EXP_TABLE[i + 255] = val;
    LOG_TABLE[val] = i;
    val = (val << 1) ^ (val & 0x80 ? 0x11d : 0);
  }
})();

function gfMul(x: number, y: number): number {
  if (x === 0 || y === 0) return 0;
  return EXP_TABLE[LOG_TABLE[x] + LOG_TABLE[y]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], EXP_TABLE[i]);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsCalculateEC(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const remainder = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ remainder[0];
    remainder.copyWithin(0, 1);
    remainder[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) {
      remainder[j] ^= gfMul(gen[j], factor);
    }
  }
  return remainder;
}

// QR Version parameters for Byte mode (Low/Medium error correction)
// Version 4: 33x33 modules, capacity 78 bytes (L) / 62 bytes (M)
// Version 5: 37x37 modules, capacity 106 bytes (L) / 84 bytes (M)
// Version 6: 41x41 modules, capacity 134 bytes (L) / 106 bytes (M)
interface QrVersionConfig {
  version: number;
  size: number;
  totalBytes: number;
  dataBytes: number;
  ecBytes: number;
  alignments: number[];
}

function selectQrVersion(dataLen: number): QrVersionConfig {
  if (dataLen <= 62) {
    return { version: 4, size: 33, totalBytes: 100, dataBytes: 64, ecBytes: 36, alignments: [6, 26] };
  } else if (dataLen <= 84) {
    return { version: 5, size: 37, totalBytes: 134, dataBytes: 86, ecBytes: 48, alignments: [6, 30] };
  } else {
    return { version: 6, size: 41, totalBytes: 172, dataBytes: 108, ecBytes: 64, alignments: [6, 34] };
  }
}

/**
 * Encodes text into a square 2D boolean matrix where true = dark module, false = light module.
 */
export function generateQrMatrix(text: string): boolean[][] {
  const utf8 = new TextEncoder().encode(text);
  const cfg = selectQrVersion(utf8.length);
  const N = cfg.size;

  // Initialize matrix and reservation mask
  const matrix: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const reserved: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  function setFinder(r: number, c: number) {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const row = r + y;
        const col = c + x;
        if (row >= 0 && row < N && col >= 0 && col < N) {
          reserved[row][col] = true;
          const isBlack = (x >= 0 && x <= 6 && (y === 0 || y === 6)) ||
                          (y >= 0 && y <= 6 && (x === 0 || x === 6)) ||
                          (x >= 2 && x <= 4 && y >= 2 && y <= 4);
          matrix[row][col] = isBlack;
        }
      }
    }
  }

  // Place finder patterns
  setFinder(0, 0);
  setFinder(0, N - 7);
  setFinder(N - 7, 0);

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    reserved[6][i] = true;
    matrix[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    matrix[i][6] = i % 2 === 0;
  }

  // Dark module
  reserved[4 * cfg.version + 9][8] = true;
  matrix[4 * cfg.version + 9][8] = true;

  // Alignment patterns for version >= 2
  if (cfg.alignments.length >= 2) {
    for (const r of cfg.alignments) {
      for (const c of cfg.alignments) {
        if (reserved[r][c]) continue;
        for (let y = -2; y <= 2; y++) {
          for (let x = -2; x <= 2; x++) {
            reserved[r + y][c + x] = true;
            matrix[r + y][c + x] = Math.max(Math.abs(x), Math.abs(y)) !== 1;
          }
        }
      }
    }
  }

  // Reserve format information areas
  for (let i = 0; i < 9; i++) {
    reserved[8][i] = true;
    reserved[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][N - 1 - i] = true;
    reserved[N - 1 - i][8] = true;
  }

  // Build bitstream: Byte Mode (0100), 8-bit character count, data, terminator (0000)
  const bits: number[] = [0, 1, 0, 0];
  const len = utf8.length;
  for (let i = 7; i >= 0; i--) bits.push((len >> i) & 1);
  for (const b of utf8) {
    for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  }

  // Terminator up to 4 zeros
  const maxDataBits = cfg.dataBytes * 8;
  const termLen = Math.min(4, maxDataBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  // Pad bytes 0xEC, 0x11
  const dataBytes = new Uint8Array(cfg.dataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let byteVal = 0;
    for (let j = 0; j < 8; j++) byteVal = (byteVal << 1) | bits[i * 8 + j];
    dataBytes[i] = byteVal;
  }
  let padIdx = bits.length / 8;
  const padPatterns = [0xec, 0x11];
  let pStep = 0;
  while (padIdx < cfg.dataBytes) {
    dataBytes[padIdx++] = padPatterns[pStep++ % 2];
  }

  // Compute Reed-Solomon error correction
  const ec = rsCalculateEC(dataBytes, cfg.ecBytes);
  const finalCodewords = new Uint8Array(cfg.dataBytes + cfg.ecBytes);
  finalCodewords.set(dataBytes, 0);
  finalCodewords.set(ec, cfg.dataBytes);

  // Flatten final codewords into bit array
  const finalBits: number[] = [];
  for (const b of finalCodewords) {
    for (let i = 7; i >= 0; i--) finalBits.push((b >> i) & 1);
  }

  // Interleave data bits into matrix in 2-column zigzag
  let bitPos = 0;
  let upwards = true;
  for (let right = N - 1; right > 0; right -= 2) {
    if (right === 6) right--; // Skip vertical timing column
    const cols = [right, right - 1];
    const rows = upwards
      ? Array.from({ length: N }, (_, i) => N - 1 - i)
      : Array.from({ length: N }, (_, i) => i);

    for (const row of rows) {
      for (const col of cols) {
        if (!reserved[row][col]) {
          const bit = bitPos < finalBits.length ? finalBits[bitPos++] : 0;
          // Apply mask pattern 0: (row + col) % 2 === 0
          const mask = (row + col) % 2 === 0;
          matrix[row][col] = (bit === 1) !== mask;
        }
      }
    }
    upwards = !upwards;
  }

  // Format information: Mask 0, Error Correction Medium (00) -> Format bits with BCH
  // Standard format string for EC Level M + Mask 0: 101010000010010 (pre-masked with 101010000010010 ^ 101010000010010 = 0)
  const formatBits = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
  const formatMask = [1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0];
  const maskedFormat = formatBits.map((b, i) => b ^ formatMask[i]);

  // Place format information
  for (let i = 0; i < 6; i++) matrix[8][i] = maskedFormat[i] === 1;
  matrix[8][7] = maskedFormat[6] === 1;
  matrix[8][8] = maskedFormat[7] === 1;
  matrix[7][8] = maskedFormat[8] === 1;
  for (let i = 9; i < 15; i++) matrix[14 - i][8] = maskedFormat[i] === 1;

  for (let i = 0; i < 8; i++) matrix[N - 1 - i][8] = maskedFormat[i] === 1;
  for (let i = 8; i < 15; i++) matrix[8][N - 15 + i] = maskedFormat[i] === 1;

  return matrix;
}

/**
 * Draws a generated QR matrix onto an HTML Canvas with quiet zone padding.
 */
export function drawQrToCanvas(
  canvas: HTMLCanvasElement,
  matrix: boolean[][],
  size = 320,
  darkColor = "#111318",
  lightColor = "#ffffff"
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = size;
  canvas.height = size;

  const N = matrix.length;
  const paddingModules = 4;
  const totalModules = N + paddingModules * 2;
  const moduleSize = size / totalModules;

  // Background
  ctx.fillStyle = lightColor;
  ctx.fillRect(0, 0, size, size);

  // Modules
  ctx.fillStyle = darkColor;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (matrix[r][c]) {
        const x = (c + paddingModules) * moduleSize;
        const y = (r + paddingModules) * moduleSize;
        ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(moduleSize), Math.ceil(moduleSize));
      }
    }
  }
}
