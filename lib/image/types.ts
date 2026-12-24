export type OutputFormat = "jpeg" | "png" | "webp";

export interface DecodedImage {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  close: () => void;
}

export interface ProcessOptions {
  format: OutputFormat;
  /** 0..1 — only meaningful for jpeg/webp; ignored for png (lossless). */
  quality?: number;
  width: number;
  height: number;
  /** Fill colour before drawing. Defaults to white for jpeg, none otherwise. */
  background?: string | null;
}

export interface ProcessedImage {
  blob: Blob;
  url: string;
  mime: string;
  format: OutputFormat;
  extension: string;
  width: number;
  height: number;
  size: number;
  filename: string;
}

export interface ImageInfo {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  mime: string;
  size: number;
}
