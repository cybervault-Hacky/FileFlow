/**
 * Local file-metadata extraction for the Inspector: a focused JPEG
 * EXIF (TIFF) parser, SHA-256 hashing via WebCrypto, and an alpha
 * probe. Everything runs in the user's browser on their own file —
 * nothing is uploaded, and GPS coordinates (when present) are
 * returned as a flagged-sensitive field for the UI to present
 * carefully rather than broadcast.
 */

export interface ExifData {
  make?: string;
  model?: string;
  software?: string;
  orientation?: number;
  dateTime?: string;
  dateTimeOriginal?: string;
  xResolution?: string;
  yResolution?: string;
  exposureTime?: string;
  fNumber?: string;
  iso?: number;
  flash?: number;
  focalLength?: string;
  pixelWidth?: number;
  pixelHeight?: number;
  colorSpace?: string;
  /** True when a GPS IFD is present (values below may be partial). */
  hasGps: boolean;
  gpsLatitude?: number;
  gpsLongitude?: number;
}

const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

/** Extract EXIF from a JPEG byte stream. Returns null when absent/invalid. */
export function parseJpegExif(bytes: Uint8Array): ExifData | null {
  try {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) return null;
      const marker = bytes[pos + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS / EOI: metadata section over
      const len = (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (len < 2 || pos + 2 + len > bytes.length) return null;
      if (marker === 0xe1) {
        const start = pos + 4;
        if (len >= 8 && bytes[start] === 0x45 && bytes[start + 1] === 0x78 && bytes[start + 2] === 0x69 && bytes[start + 3] === 0x66) {
          return parseTiff(bytes.subarray(start + 6, pos + 2 + len));
        }
      }
      pos += 2 + len;
    }
    return null;
  } catch {
    return null;
  }
}

function parseTiff(tiff: Uint8Array): ExifData | null {
  if (tiff.length < 8) return null;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return null;
  if (view.getUint16(2, little) !== 42) return null;
  const out: ExifData = { hasGps: false };

  const readValues = (type: number, count: number, valueFieldPos: number): number[] | string | null => {
    const size = (TYPE_SIZES[type] ?? 1) * count;
    const ptr = size <= 4 ? valueFieldPos : view.getUint32(valueFieldPos, little);
    if (ptr < 0 || ptr + size > tiff.length) return null;
    if (type === 2) {
      let s = "";
      for (let i = 0; i < count; i++) {
        const c = tiff[ptr + i];
        if (c === 0) break;
        s += String.fromCharCode(c);
      }
      return s.trim();
    }
    const nums: number[] = [];
    for (let i = 0; i < count; i++) {
      switch (type) {
        case 1: case 6: case 7: nums.push(tiff[ptr + i]); break;
        case 3: case 8: nums.push(view.getUint16(ptr + i * 2, little)); break;
        case 4: case 9: nums.push(view.getUint32(ptr + i * 4, little)); break;
        case 5: case 10: {
          const n = view.getUint32(ptr + i * 8, little);
          const d = view.getUint32(ptr + i * 8 + 4, little);
          nums.push(d ? n / d : 0);
          break;
        }
        case 11: nums.push(view.getFloat32(ptr + i * 4, little)); break;
        case 12: nums.push(view.getFloat64(ptr + i * 8, little)); break;
        default: nums.push(0);
      }
    }
    return nums;
  };

  const rationalStr = (v: number[] | string | null): string | undefined => {
    if (!Array.isArray(v) || !v.length) return undefined;
    return Number.isInteger(v[0]) ? String(v[0]) : v[0].toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  };

  const walkIfd = (offset: number, depth: number): void => {
    if (depth > 3 || offset < 0 || offset + 2 > tiff.length) return;
    const count = view.getUint16(offset, little);
    let exifPtr: number | null = null;
    let gpsPtr: number | null = null;
    for (let i = 0; i < count; i++) {
      const at = offset + 2 + i * 12;
      if (at + 12 > tiff.length) return;
      const tag = view.getUint16(at, little);
      const type = view.getUint16(at + 2, little);
      const n = view.getUint32(at + 4, little);
      const valPos = at + 8;
      const nums = () => {
        const v = readValues(type, n, valPos);
        return Array.isArray(v) ? v : null;
      };
      const str = () => {
        const v = readValues(type, n, valPos);
        return typeof v === "string" && v ? v : undefined;
      };
      switch (tag) {
        case 0x010f: out.make = str(); break;
        case 0x0110: out.model = str(); break;
        case 0x0112: out.orientation = nums()?.[0]; break;
        case 0x011a: out.xResolution = rationalStr(nums()); break;
        case 0x011b: out.yResolution = rationalStr(nums()); break;
        case 0x0131: out.software = str(); break;
        case 0x0132: out.dateTime = str(); break;
        case 0x8769: exifPtr = nums()?.[0] ?? null; break;
        case 0x8825: gpsPtr = nums()?.[0] ?? null; break;
        // Exif IFD tags (only meaningful when depth > 0, harmless otherwise)
        case 0x829a: out.exposureTime = rationalStr(nums()); break;
        case 0x829d: out.fNumber = rationalStr(nums()); break;
        case 0x8827: out.iso = nums()?.[0]; break;
        case 0x9003: out.dateTimeOriginal = str(); break;
        case 0x9209: out.flash = nums()?.[0]; break;
        case 0x920a: out.focalLength = rationalStr(nums()); break;
        case 0xa001: out.colorSpace = nums()?.[0] === 1 ? "sRGB" : "Uncalibrated"; break;
        case 0xa002: out.pixelWidth = nums()?.[0]; break;
        case 0xa003: out.pixelHeight = nums()?.[0]; break;
        default: break;
      }
    }
    if (exifPtr !== null) walkIfd(exifPtr, depth + 1);
    if (gpsPtr !== null) {
      out.hasGps = true;
      readGps(gpsPtr);
    }
  };

  const readGps = (offset: number): void => {
    if (offset + 2 > tiff.length) return;
    const count = view.getUint16(offset, little);
    let latRef = "N";
    let lonRef = "E";
    let lat: number[] | null = null;
    let lon: number[] | null = null;
    for (let i = 0; i < count; i++) {
      const at = offset + 2 + i * 12;
      if (at + 12 > tiff.length) return;
      const tag = view.getUint16(at, little);
      const type = view.getUint16(at + 2, little);
      const n = view.getUint32(at + 4, little);
      const v = readValues(type, n, at + 8);
      if (tag === 1 && typeof v === "string" && v) latRef = v;
      if (tag === 3 && typeof v === "string" && v) lonRef = v;
      if (tag === 2 && Array.isArray(v)) lat = v;
      if (tag === 4 && Array.isArray(v)) lon = v;
    }
    const toDecimal = (dms: number[] | null, ref: string, posRef: string): number | undefined => {
      if (!dms || dms.length < 3) return undefined;
      const val = dms[0] + dms[1] / 60 + dms[2] / 3600;
      return ref === posRef ? val : -val;
    };
    out.gpsLatitude = toDecimal(lat, latRef, "N");
    out.gpsLongitude = toDecimal(lon, lonRef, "E");
  };

  walkIfd(view.getUint32(4, little), 0);
  return out;
}

/** SHA-256 hex digest via WebCrypto (requires a secure context). */
export async function sha256Hex(data: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("SHA-256 needs a secure browser context (https or localhost).");
  const digest = await subtle.digest("SHA-256", data as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const ORIENTATION_LABELS: Record<number, string> = {
  1: "Normal (0°)",
  2: "Mirrored horizontally",
  3: "Rotated 180°",
  4: "Mirrored vertically",
  5: "Mirrored + rotated 90° CW",
  6: "Rotated 90° CW",
  7: "Mirrored + rotated 90° CCW",
  8: "Rotated 90° CCW",
};
