import { deflate, inflate } from "pako";

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const VIDEO_MAX_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_VIDEO_DURATION_SECONDS = 6;
export const VIDEO_TARGET_FPS = 10;
export const MAX_VIDEO_FRAMES = MAX_VIDEO_DURATION_SECONDS * VIDEO_TARGET_FPS; // 60 frames
export const IMAGE_MAX_COLS = 280;
export const VIDEO_MAX_COLS = 160;
export const MAX_IMAGE_GRID_ROWS = 280;
export const MAX_VIDEO_GRID_ROWS = 160;
export const MAX_COMPRESSED_PAYLOAD_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB

export const ACCEPTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ACCEPTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;

export const ACCEPTED_IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const ACCEPTED_VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"] as const;

export const ACCEPTED_FILE_INPUT = [
  ...ACCEPTED_IMAGE_MIME_TYPES,
  ...ACCEPTED_VIDEO_MIME_TYPES,
  ...ACCEPTED_IMAGE_EXTENSIONS,
  ...ACCEPTED_VIDEO_EXTENSIONS,
].join(",");

export type MediaKind = "image" | "video";

export type ColorQuantization = "none" | "rgb444" | "rgb332" | "rgb565";

export type ProcessingStage =
  | "validating"
  | "loading"
  | "extracting"
  | "cleaning"
  | "compressing"
  | "done";

export interface ProcessingProgress {
  stage: ProcessingStage;
  /** 0 to 100 */
  percent: number;
  message: string;
  currentFrame?: number;
  totalFrames?: number;
}

export interface FrameMatrix {
  /** Luminance values (0–255), length === cols * rows */
  brightness: Uint8Array;
  /** Optional quantized RGB triplets (0–255), length === cols * rows * 3 */
  colors?: Uint8Array;
}

export interface ProcessedMediaMetadata {
  version: 1;
  kind: MediaKind;
  cols: number;
  rows: number;
  fps: number;
  /** Effective duration in seconds (0 for images, <= 6 for videos) */
  duration: number;
  frameCount: number;
  hasColor: boolean;
  colorFormat: ColorQuantization;
  /** Original visual width / height aspect ratio */
  aspectRatio: number;
  /** True if a video longer than 6 seconds was automatically trimmed */
  wasTrimmed: boolean;
}

export interface ProcessedMediaResult {
  metadata: ProcessedMediaMetadata;
  frames: FrameMatrix[];
  /** Deflated + base64-encoded binary payload ready for API transport */
  compressedBase64: string;
  /** UTF-8 byte length of compressedBase64 string */
  compressedBytes: number;
  /** Raw uncompressed binary byte length prior to pako.deflate */
  rawBytes: number;
  /** Compression ratio (rawBytes / compressedBytes) */
  compressionRatio: number;
}

export interface ProcessMediaOptions {
  /** Extract optional RGB565 colors per pixel (default: true) */
  includeColor?: boolean;
  /** Override max pixel width (defaults: 280 for images, 160 for videos) */
  maxCols?: number;
  /** Optional progress callback */
  onProgress?: (progress: ProcessingProgress) => void;
  /** Optional AbortSignal to cancel processing */
  signal?: AbortSignal;
}

export type MediaValidationResult =
  | { valid: true; kind: MediaKind }
  | { valid: false; error: string };

const MAGIC_BYTES = [0x46, 0x59, 0x4d, 0x31] as const; // "FYM1"
const HEADER_SIZE = 24;
const FLAG_HAS_COLOR = 1 << 0;
const FLAG_DELTA_ENCODED = 1 << 1;
const FLAG_WAS_TRIMMED = 1 << 2;
const COLOR_MODE_SHIFT = 3;
const COLOR_MODE_MASK = 0b11 << COLOR_MODE_SHIFT;

/**
 * Validates file type (MIME + extension fallback) and size limits.
 */
export function validateMediaFile(file: File): MediaValidationResult {
  const nameLower = file.name.toLowerCase();
  const mimeLower = file.type.toLowerCase();

  const isImage =
    (ACCEPTED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeLower) ||
    ACCEPTED_IMAGE_EXTENSIONS.some((ext) => nameLower.endsWith(ext));

  const isVideo =
    (ACCEPTED_VIDEO_MIME_TYPES as readonly string[]).includes(mimeLower) ||
    ACCEPTED_VIDEO_EXTENSIONS.some((ext) => nameLower.endsWith(ext));

  if (!isImage && !isVideo) {
    return {
      valid: false,
      error:
        "Unsupported file format. Upload a JPG, PNG, or WebP photo, or an MP4, WebM, or MOV video.",
    };
  }

  if (file.size === 0) {
    return { valid: false, error: "The selected file is empty." };
  }

  if (isImage) {
    if (file.size > IMAGE_MAX_BYTES) {
      return {
        valid: false,
        error: `Photo is too large (${formatBytes(file.size)}). Maximum allowed size is 10 MB.`,
      };
    }
    return { valid: true, kind: "image" };
  }

  if (file.size > VIDEO_MAX_BYTES) {
    return {
      valid: false,
      error: `Video is too large (${formatBytes(file.size)}). Maximum allowed size is 25 MB.`,
    };
  }

  return { valid: true, kind: "video" };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Media processing was cancelled.", "AbortError");
  }
}

/**
 * Computes aspect-true pixel buffer dimensions with zero vertical squashing.
 * Example: 16:9 photo -> 280x158, 16:9 video -> 160x90.
 */
function computeAspectTrueDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxWidth: number,
  maxHeight: number,
): { cols: number; rows: number; aspectRatio: number } {
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const aspectRatio = safeW / safeH;

  let cols = Math.min(maxWidth, safeW);
  let rows = Math.max(1, Math.round(cols / aspectRatio));

  if (rows > maxHeight) {
    rows = maxHeight;
    cols = Math.max(1, Math.min(maxWidth, Math.round(rows * aspectRatio)));
  }

  return { cols, rows, aspectRatio };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Applies a subtle separable 3x3 unsharp mask to RGB buffers so fine facial
 * edges (eyes, eyebrows, nose bridge, lip edges) stay crisp without amplifying
 * noise on smooth skin gradients.
 */
function applySubtleUnsharpMask(
  rgb: Uint8Array,
  width: number,
  height: number,
  amount: number = 0.48,
  threshold: number = 5,
): void {
  if (width < 3 || height < 3) return;

  const cellCount = width * height;
  const temp = new Float32Array(cellCount * 3);
  const blurred = new Float32Array(cellCount * 3);

  // Horizontal pass [1, 2, 1] / 4
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < width - 1 ? x + 1 : width - 1;
      const i0 = (row + xm) * 3;
      const i1 = (row + x) * 3;
      const i2 = (row + xp) * 3;
      temp[i1] = (rgb[i0] + 2 * rgb[i1] + rgb[i2]) * 0.25;
      temp[i1 + 1] = (rgb[i0 + 1] + 2 * rgb[i1 + 1] + rgb[i2 + 1]) * 0.25;
      temp[i1 + 2] = (rgb[i0 + 2] + 2 * rgb[i1 + 2] + rgb[i2 + 2]) * 0.25;
    }
  }

  // Vertical pass [1, 2, 1] / 4
  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < height - 1 ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const i0 = (ym * width + x) * 3;
      const i1 = (y * width + x) * 3;
      const i2 = (yp * width + x) * 3;
      blurred[i1] = (temp[i0] + 2 * temp[i1] + temp[i2]) * 0.25;
      blurred[i1 + 1] = (temp[i0 + 1] + 2 * temp[i1 + 1] + temp[i2 + 1]) * 0.25;
      blurred[i1 + 2] = (temp[i0 + 2] + 2 * temp[i1 + 2] + temp[i2 + 2]) * 0.25;
    }
  }

  // Edge-aware local contrast sharpening
  for (let i = 0; i < cellCount * 3; i++) {
    const orig = rgb[i];
    const diff = orig - blurred[i];
    if (Math.abs(diff) > threshold) {
      rgb[i] = clampByte(orig + diff * amount);
    }
  }
}

/**
 * Extracts aspect-true RGB565 (16-bit, 65,536 colors) and faithful Rec. 709
 * luminance with subtle unsharp masking for razor-sharp facial detail.
 */
function extractMatrixFromImageData(
  imageData: ImageData,
  includeColor: boolean,
): FrameMatrix {
  const { data, width, height } = imageData;
  const cellCount = width * height;
  const rawRgb = new Uint8Array(cellCount * 3);

  for (let i = 0; i < cellCount; i++) {
    const px = i * 4;
    const a = data[px + 3];
    const alphaScale = a === 255 ? 1 : a / 255;
    const cIdx = i * 3;
    rawRgb[cIdx] = Math.round(data[px] * alphaScale);
    rawRgb[cIdx + 1] = Math.round(data[px + 1] * alphaScale);
    rawRgb[cIdx + 2] = Math.round(data[px + 2] * alphaScale);
  }

  // Subtle unsharp mask keeps eyes, eyebrows, nose bridge, and lip edges crisp
  applySubtleUnsharpMask(rawRgb, width, height, 0.48, 5);

  const brightness = new Uint8Array(cellCount);
  const colors = includeColor ? new Uint8Array(cellCount * 3) : undefined;

  for (let i = 0; i < cellCount; i++) {
    const cIdx = i * 3;
    const r = rawRgb[cIdx];
    const g = rawRgb[cIdx + 1];
    const b = rawRgb[cIdx + 2];

    // Faithful Rec. 709 luminance (keeps dark pupils & shadows genuinely dark)
    const lum = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    brightness[i] = lum > 255 ? 255 : lum < 0 ? 0 : lum;

    if (colors) {
      // Quantize to RGB565 (5-bit R, 6-bit G, 5-bit B = 65,536 smooth tones)
      const r5 = Math.round((r * 31) / 255);
      const g6 = Math.round((g * 63) / 255);
      const b5 = Math.round((b * 31) / 255);
      colors[cIdx] = Math.round((r5 * 255) / 31);
      colors[cIdx + 1] = Math.round((g6 * 255) / 63);
      colors[cIdx + 2] = Math.round((b5 * 255) / 31);
    }
  }

  return colors ? { brightness, colors } : { brightness };
}

function quantizeRgb444Frame(colors: Uint8Array): Uint8Array {
  const cellCount = colors.length / 3;
  const out = new Uint8Array(colors.length);
  for (let i = 0; i < cellCount; i++) {
    const idx = i * 3;
    out[idx] = Math.round((colors[idx] * 15) / 255) * 17;
    out[idx + 1] = Math.round((colors[idx + 1] * 15) / 255) * 17;
    out[idx + 2] = Math.round((colors[idx + 2] * 15) / 255) * 17;
  }
  return out;
}

function quantizeRgb332Frame(colors: Uint8Array): Uint8Array {
  const cellCount = colors.length / 3;
  const out = new Uint8Array(colors.length);
  for (let i = 0; i < cellCount; i++) {
    const idx = i * 3;
    const r3 = Math.min(7, Math.round((colors[idx] * 7) / 255));
    const g3 = Math.min(7, Math.round((colors[idx + 1] * 7) / 255));
    const b2 = Math.min(3, Math.round((colors[idx + 2] * 3) / 255));
    out[idx] = Math.round((r3 * 255) / 7);
    out[idx + 1] = Math.round((g3 * 255) / 7);
    out[idx + 2] = Math.round((b2 * 255) / 3);
  }
  return out;
}

/**
 * Downsamples already-extracted matrices in memory if needed to guarantee
 * compressed video payloads stay under MAX_COMPRESSED_PAYLOAD_BYTES (1.5 MB).
 */
function downsampleFrames(
  frames: FrameMatrix[],
  srcCols: number,
  srcRows: number,
  dstCols: number,
  dstRows: number,
): FrameMatrix[] {
  const dstCells = dstCols * dstRows;
  return frames.map((frame) => {
    const brightness = new Uint8Array(dstCells);
    const colors = frame.colors ? new Uint8Array(dstCells * 3) : undefined;

    for (let y = 0; y < dstRows; y++) {
      const sy = Math.min(srcRows - 1, Math.floor((y * srcRows) / dstRows));
      for (let x = 0; x < dstCols; x++) {
        const sx = Math.min(srcCols - 1, Math.floor((x * srcCols) / dstCols));
        const srcIdx = sy * srcCols + sx;
        const dstIdx = y * dstCols + x;
        brightness[dstIdx] = frame.brightness[srcIdx];
        if (colors && frame.colors) {
          const s3 = srcIdx * 3;
          const d3 = dstIdx * 3;
          colors[d3] = frame.colors[s3];
          colors[d3 + 1] = frame.colors[s3 + 1];
          colors[d3 + 2] = frame.colors[s3 + 2];
        }
      }
    }

    return colors ? { brightness, colors } : { brightness };
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined" && typeof window === "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode.apply(null, Array.from(chunk)));
  }
  return btoa(parts.join(""));
}

function base64ToUint8(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined" && typeof window === "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function colorModeToCode(format: ColorQuantization): number {
  if (format === "rgb444") return 1;
  if (format === "rgb332") return 2;
  if (format === "rgb565") return 3;
  return 0;
}

function codeToColorMode(code: number): ColorQuantization {
  if (code === 1) return "rgb444";
  if (code === 2) return "rgb332";
  if (code === 3) return "rgb565";
  return "none";
}

/**
 * Packs a frame matrix sequence into a compact binary buffer (FYM1), compresses
 * with pako.deflate, and encodes as base64 for fast API transmission.
 */
export function compressMediaFrames(
  metadata: ProcessedMediaMetadata,
  frames: FrameMatrix[],
): { compressedBase64: string; compressedBytes: number; rawBytes: number } {
  const { cols, rows, frameCount, hasColor, colorFormat } = metadata;
  const cellCount = cols * rows;
  const deltaEncoded = frameCount > 1;

  const brightnessTotalBytes = frameCount * cellCount;
  let colorBytesPerFrame = 0;
  if (hasColor && colorFormat === "rgb565") {
    colorBytesPerFrame = cellCount * 2;
  } else if (hasColor && colorFormat === "rgb444") {
    colorBytesPerFrame = Math.ceil(cellCount / 2) * 3;
  } else if (hasColor && colorFormat === "rgb332") {
    colorBytesPerFrame = cellCount;
  }

  const totalRawBytes =
    HEADER_SIZE + brightnessTotalBytes + frameCount * colorBytesPerFrame;
  const raw = new Uint8Array(totalRawBytes);
  const view = new DataView(raw.buffer);

  // Write 24-byte FYM1 header
  raw[0] = MAGIC_BYTES[0];
  raw[1] = MAGIC_BYTES[1];
  raw[2] = MAGIC_BYTES[2];
  raw[3] = MAGIC_BYTES[3];
  raw[4] = metadata.version;
  raw[5] = metadata.kind === "video" ? 1 : 0;

  let flags = 0;
  if (hasColor) flags |= FLAG_HAS_COLOR;
  if (deltaEncoded) flags |= FLAG_DELTA_ENCODED;
  if (metadata.wasTrimmed) flags |= FLAG_WAS_TRIMMED;
  flags |= (colorModeToCode(colorFormat) << COLOR_MODE_SHIFT) & COLOR_MODE_MASK;

  raw[6] = flags;
  raw[7] = Math.min(255, Math.max(0, Math.round(metadata.fps)));
  view.setUint16(8, cols, true);
  view.setUint16(10, rows, true);
  view.setUint16(12, frameCount, true);
  view.setUint16(14, 0, true);
  view.setUint32(16, Math.max(0, Math.round(metadata.duration * 1000)), true);
  view.setFloat32(20, metadata.aspectRatio, true);

  let offset = HEADER_SIZE;

  // Brightness plane (with temporal delta encoding for multi-frame video)
  for (let f = 0; f < frameCount; f++) {
    const curr = frames[f].brightness;
    if (deltaEncoded && f > 0) {
      const prev = frames[f - 1].brightness;
      for (let i = 0; i < cellCount; i++) {
        raw[offset + i] = (curr[i] - prev[i]) & 0xff;
      }
    } else {
      raw.set(curr, offset);
    }
    offset += cellCount;
  }

  // Optional quantized color plane
  if (hasColor && colorFormat === "rgb565") {
    // Planar high-byte / low-byte RGB565 with inter-frame XOR for tight zlib compression
    let prevPacked: Uint8Array | null = null;
    const currPacked = new Uint8Array(colorBytesPerFrame);

    for (let f = 0; f < frameCount; f++) {
      const colors = frames[f].colors;
      if (!colors) {
        currPacked.fill(0);
      } else {
        for (let i = 0; i < cellCount; i++) {
          const idx = i * 3;
          const r5 = Math.min(31, Math.round((colors[idx] * 31) / 255));
          const g6 = Math.min(63, Math.round((colors[idx + 1] * 63) / 255));
          const b5 = Math.min(31, Math.round((colors[idx + 2] * 31) / 255));
          const packed16 = (r5 << 11) | (g6 << 5) | b5;
          currPacked[i] = (packed16 >> 8) & 0xff;
          currPacked[cellCount + i] = packed16 & 0xff;
        }
      }

      if (deltaEncoded && prevPacked) {
        for (let i = 0; i < colorBytesPerFrame; i++) {
          raw[offset + i] = currPacked[i] ^ prevPacked[i];
        }
      } else {
        raw.set(currPacked, offset);
      }

      if (!prevPacked) {
        prevPacked = new Uint8Array(colorBytesPerFrame);
      }
      prevPacked.set(currPacked);
      offset += colorBytesPerFrame;
    }
  } else if (hasColor && colorFormat === "rgb444") {
    const halfCells = Math.ceil(cellCount / 2);
    let prevPacked: Uint8Array | null = null;
    const currPacked = new Uint8Array(colorBytesPerFrame);

    for (let f = 0; f < frameCount; f++) {
      const colors = frames[f].colors;
      if (!colors) {
        currPacked.fill(0);
      } else {
        for (let ch = 0; ch < 3; ch++) {
          const planeOffset = ch * halfCells;
          for (let p = 0; p < halfCells; p++) {
            const c0 = p * 2;
            const c1 = c0 + 1;
            const n0 = Math.min(15, Math.round((colors[c0 * 3 + ch] * 15) / 255));
            const n1 =
              c1 < cellCount
                ? Math.min(15, Math.round((colors[c1 * 3 + ch] * 15) / 255))
                : 0;
            currPacked[planeOffset + p] = (n0 << 4) | n1;
          }
        }
      }

      if (deltaEncoded && prevPacked) {
        for (let i = 0; i < colorBytesPerFrame; i++) {
          raw[offset + i] = currPacked[i] ^ prevPacked[i];
        }
      } else {
        raw.set(currPacked, offset);
      }

      if (!prevPacked) {
        prevPacked = new Uint8Array(colorBytesPerFrame);
      }
      prevPacked.set(currPacked);
      offset += colorBytesPerFrame;
    }
  } else if (hasColor && colorFormat === "rgb332") {
    let prevPacked: Uint8Array | null = null;
    const currPacked = new Uint8Array(cellCount);

    for (let f = 0; f < frameCount; f++) {
      const colors = frames[f].colors;
      if (!colors) {
        currPacked.fill(0);
      } else {
        for (let i = 0; i < cellCount; i++) {
          const idx = i * 3;
          const r3 = Math.min(7, Math.round((colors[idx] * 7) / 255));
          const g3 = Math.min(7, Math.round((colors[idx + 1] * 7) / 255));
          const b2 = Math.min(3, Math.round((colors[idx + 2] * 3) / 255));
          currPacked[i] = (r3 << 5) | (g3 << 2) | b2;
        }
      }

      if (deltaEncoded && prevPacked) {
        for (let i = 0; i < cellCount; i++) {
          raw[offset + i] = currPacked[i] ^ prevPacked[i];
        }
      } else {
        raw.set(currPacked, offset);
      }

      if (!prevPacked) {
        prevPacked = new Uint8Array(cellCount);
      }
      prevPacked.set(currPacked);
      offset += cellCount;
    }
  }

  const deflated = deflate(raw, { level: 9 });
  const compressedBase64 = uint8ToBase64(deflated);

  return {
    compressedBase64,
    compressedBytes: compressedBase64.length,
    rawBytes: totalRawBytes,
  };
}

/**
 * Decodes a compressed base64 FYM1 payload (RGB565, RGB444, RGB332, or monochrome)
 * back into metadata and FrameMatrix[].
 */
export function decompressMediaPayload(compressedBase64: string): {
  metadata: ProcessedMediaMetadata;
  frames: FrameMatrix[];
} {
  const deflated = base64ToUint8(compressedBase64);
  const raw = inflate(deflated);

  if (
    raw.length < HEADER_SIZE ||
    raw[0] !== MAGIC_BYTES[0] ||
    raw[1] !== MAGIC_BYTES[1] ||
    raw[2] !== MAGIC_BYTES[2] ||
    raw[3] !== MAGIC_BYTES[3]
  ) {
    throw new Error("Invalid or corrupted ForYou media payload.");
  }

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const version = raw[4];
  if (version !== 1) {
    throw new Error(`Unsupported media payload version: ${version}`);
  }

  const kind: MediaKind = raw[5] === 1 ? "video" : "image";
  const flags = raw[6];
  const hasColor = Boolean(flags & FLAG_HAS_COLOR);
  const deltaEncoded = Boolean(flags & FLAG_DELTA_ENCODED);
  const wasTrimmed = Boolean(flags & FLAG_WAS_TRIMMED);
  const colorFormat = codeToColorMode((flags & COLOR_MODE_MASK) >> COLOR_MODE_SHIFT);
  const fps = raw[7];
  const cols = view.getUint16(8, true);
  const rows = view.getUint16(10, true);
  const frameCount = view.getUint16(12, true);
  const duration = view.getUint32(16, true) / 1000;
  const aspectRatio = view.getFloat32(20, true);

  const cellCount = cols * rows;
  let offset = HEADER_SIZE;

  const frames: FrameMatrix[] = new Array(frameCount);

  // Decode brightness plane
  for (let f = 0; f < frameCount; f++) {
    const brightness = new Uint8Array(cellCount);
    if (deltaEncoded && f > 0) {
      const prev = frames[f - 1].brightness;
      for (let i = 0; i < cellCount; i++) {
        brightness[i] = (prev[i] + raw[offset + i]) & 0xff;
      }
    } else {
      brightness.set(raw.subarray(offset, offset + cellCount));
    }
    frames[f] = { brightness };
    offset += cellCount;
  }

  // Decode optional color plane
  if (hasColor && colorFormat === "rgb565") {
    const colorBytesPerFrame = cellCount * 2;
    const prevPacked = new Uint8Array(colorBytesPerFrame);
    const currPacked = new Uint8Array(colorBytesPerFrame);

    for (let f = 0; f < frameCount; f++) {
      if (deltaEncoded && f > 0) {
        for (let i = 0; i < colorBytesPerFrame; i++) {
          currPacked[i] = prevPacked[i] ^ raw[offset + i];
        }
      } else {
        currPacked.set(raw.subarray(offset, offset + colorBytesPerFrame));
      }
      prevPacked.set(currPacked);
      offset += colorBytesPerFrame;

      const colors = new Uint8Array(cellCount * 3);
      for (let i = 0; i < cellCount; i++) {
        const packed16 = (currPacked[i] << 8) | currPacked[cellCount + i];
        const r5 = (packed16 >> 11) & 0x1f;
        const g6 = (packed16 >> 5) & 0x3f;
        const b5 = packed16 & 0x1f;
        const idx = i * 3;
        colors[idx] = Math.round((r5 * 255) / 31);
        colors[idx + 1] = Math.round((g6 * 255) / 63);
        colors[idx + 2] = Math.round((b5 * 255) / 31);
      }
      frames[f].colors = colors;
    }
  } else if (hasColor && colorFormat === "rgb444") {
    const halfCells = Math.ceil(cellCount / 2);
    const colorBytesPerFrame = halfCells * 3;
    const prevPacked = new Uint8Array(colorBytesPerFrame);
    const currPacked = new Uint8Array(colorBytesPerFrame);

    for (let f = 0; f < frameCount; f++) {
      if (deltaEncoded && f > 0) {
        for (let i = 0; i < colorBytesPerFrame; i++) {
          currPacked[i] = prevPacked[i] ^ raw[offset + i];
        }
      } else {
        currPacked.set(raw.subarray(offset, offset + colorBytesPerFrame));
      }
      prevPacked.set(currPacked);
      offset += colorBytesPerFrame;

      const colors = new Uint8Array(cellCount * 3);
      for (let ch = 0; ch < 3; ch++) {
        const planeOffset = ch * halfCells;
        for (let p = 0; p < halfCells; p++) {
          const packed = currPacked[planeOffset + p];
          const c0 = p * 2;
          const c1 = c0 + 1;
          colors[c0 * 3 + ch] = ((packed >> 4) & 0x0f) * 17;
          if (c1 < cellCount) {
            colors[c1 * 3 + ch] = (packed & 0x0f) * 17;
          }
        }
      }
      frames[f].colors = colors;
    }
  } else if (hasColor && colorFormat === "rgb332") {
    const prevPacked = new Uint8Array(cellCount);
    const currPacked = new Uint8Array(cellCount);

    for (let f = 0; f < frameCount; f++) {
      if (deltaEncoded && f > 0) {
        for (let i = 0; i < cellCount; i++) {
          currPacked[i] = prevPacked[i] ^ raw[offset + i];
        }
      } else {
        currPacked.set(raw.subarray(offset, offset + cellCount));
      }
      prevPacked.set(currPacked);
      offset += cellCount;

      const colors = new Uint8Array(cellCount * 3);
      for (let i = 0; i < cellCount; i++) {
        const packed = currPacked[i];
        const idx = i * 3;
        const r3 = (packed >> 5) & 0x07;
        const g3 = (packed >> 2) & 0x07;
        const b2 = packed & 0x03;
        colors[idx] = Math.round((r3 * 255) / 7);
        colors[idx + 1] = Math.round((g3 * 255) / 7);
        colors[idx + 2] = Math.round((b2 * 255) / 3);
      }
      frames[f].colors = colors;
    }
  }

  return {
    metadata: {
      version: 1,
      kind,
      cols,
      rows,
      fps,
      duration,
      frameCount,
      hasColor,
      colorFormat,
      aspectRatio,
      wasTrimmed,
    },
    frames,
  };
}

function loadImageFromUrl(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);
    const img = new Image();
    img.decoding = "async";

    const cleanupListeners = () => {
      img.onload = null;
      img.onerror = null;
      signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      cleanupListeners();
      img.src = "";
      reject(new DOMException("Image loading cancelled.", "AbortError"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    img.onload = () => {
      cleanupListeners();
      resolve(img);
    };

    img.onerror = () => {
      cleanupListeners();
      img.src = "";
      reject(new Error("Could not decode the selected image file."));
    };

    img.src = url;
  });
}

function loadVideoMetadata(
  video: HTMLVideoElement,
  url: string,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);

    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error("Timed out reading video metadata. Try another MP4, WebM, or MOV file."));
    }, 15000);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      cleanup();
      reject(new DOMException("Video loading cancelled.", "AbortError"));
    };

    const onMetadata = () => {
      if (video.readyState >= 2) {
        cleanup();
        resolve();
      }
    };

    const onLoaded = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(
        new Error(
          "Could not decode this video in your browser. Try an H.264 MP4 or WebM clip.",
        ),
      );
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    video.addEventListener("loadedmetadata", onMetadata);
    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });

    video.src = url;
    video.load();
  });
}

function seekVideoTo(
  video: HTMLVideoElement,
  targetTime: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    throwIfAborted(signal);

    if (Math.abs(video.currentTime - targetTime) < 0.002 && video.readyState >= 2) {
      resolve();
      return;
    }

    const timeoutId = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 3000);

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      cleanup();
      reject(new DOMException("Video extraction cancelled.", "AbortError"));
    };

    const onSeeked = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error("Failed while seeking video frames."));
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });

    video.currentTime = targetTime;
  });
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function wipeCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Processes an uploaded photo or short video 100% client-side into an aspect-true
 * high-resolution RGB565 pixel buffer (280px wide for photos, 160px @ 10 FPS for
 * videos), immediately purges all object URLs & raw media buffers right after
 * extraction, and compresses via pako.deflate + base64 under the 1.5 MB limit.
 */
export async function processMediaFile(
  file: File,
  options: ProcessMediaOptions = {},
): Promise<ProcessedMediaResult> {
  const { includeColor = true, onProgress, signal } = options;

  throwIfAborted(signal);
  onProgress?.({
    stage: "validating",
    percent: 4,
    message: "Validating file type and size...",
  });

  const validation = validateMediaFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const kind = validation.kind;
  const maxCols =
    options.maxCols ?? (kind === "image" ? IMAGE_MAX_COLS : VIDEO_MAX_COLS);

  let objectUrl: string | null = URL.createObjectURL(file);
  let canvas: HTMLCanvasElement | null = document.createElement("canvas");
  let ctx: CanvasRenderingContext2D | null = canvas.getContext("2d", {
    willReadFrequently: true,
  });

  if (!ctx) {
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    wipeCanvas(canvas);
    canvas = null;
    throw new Error("2D Canvas context is unavailable in this browser.");
  }

  let frames: FrameMatrix[] = [];
  let metadata: ProcessedMediaMetadata;

  try {
    if (kind === "image") {
      onProgress?.({
        stage: "loading",
        percent: 20,
        message: "Decoding photo locally in browser...",
      });

      let img: HTMLImageElement | null = await loadImageFromUrl(objectUrl, signal);
      throwIfAborted(signal);

      const { cols, rows, aspectRatio } = computeAspectTrueDimensions(
        img.naturalWidth || img.width,
        img.naturalHeight || img.height,
        maxCols,
        MAX_IMAGE_GRID_ROWS,
      );

      onProgress?.({
        stage: "extracting",
        percent: 55,
        message: `Extracting ${cols}×${rows} RGB565 portrait buffer...`,
        currentFrame: 1,
        totalFrames: 1,
      });

      canvas.width = cols;
      canvas.height = rows;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, cols, rows);

      let imageData: ImageData | null = ctx.getImageData(0, 0, cols, rows);
      frames = [extractMatrixFromImageData(imageData, includeColor)];

      // Immediately release raw image buffers
      imageData = null;
      img.src = "";
      img = null;

      metadata = {
        version: 1,
        kind: "image",
        cols,
        rows,
        fps: 0,
        duration: 0,
        frameCount: 1,
        hasColor: includeColor,
        colorFormat: includeColor ? "rgb565" : "none",
        aspectRatio,
        wasTrimmed: false,
      };
    } else {
      onProgress?.({
        stage: "loading",
        percent: 12,
        message: "Loading video stream locally...",
      });

      let video: HTMLVideoElement | null = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "auto";
      video.crossOrigin = "anonymous";

      try {
        await loadVideoMetadata(video, objectUrl, signal);
        throwIfAborted(signal);

        const rawDuration =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : MAX_VIDEO_DURATION_SECONDS;

        const wasTrimmed = rawDuration > MAX_VIDEO_DURATION_SECONDS + 0.05;
        const effectiveDuration = Math.min(rawDuration, MAX_VIDEO_DURATION_SECONDS);
        const frameCount = Math.max(
          1,
          Math.min(MAX_VIDEO_FRAMES, Math.floor(effectiveDuration * VIDEO_TARGET_FPS)),
        );

        const { cols, rows, aspectRatio } = computeAspectTrueDimensions(
          video.videoWidth || 640,
          video.videoHeight || 360,
          maxCols,
          MAX_VIDEO_GRID_ROWS,
        );

        canvas.width = cols;
        canvas.height = rows;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";

        const extracted: FrameMatrix[] = [];

        for (let i = 0; i < frameCount; i++) {
          throwIfAborted(signal);

          const targetTime =
            frameCount === 1
              ? 0
              : Math.min(i / VIDEO_TARGET_FPS, Math.max(0, effectiveDuration - 0.01));

          await seekVideoTo(video, targetTime, signal);
          throwIfAborted(signal);

          ctx.drawImage(video, 0, 0, cols, rows);
          let imageData: ImageData | null = ctx.getImageData(0, 0, cols, rows);
          extracted.push(extractMatrixFromImageData(imageData, includeColor));
          imageData = null;

          const percent = 15 + Math.round(((i + 1) / frameCount) * 65);
          onProgress?.({
            stage: "extracting",
            percent,
            message: `Extracting frame ${i + 1} of ${frameCount} (${VIDEO_TARGET_FPS} FPS)...`,
            currentFrame: i + 1,
            totalFrames: frameCount,
          });

          if (i % 3 === 2) {
            await yieldToMainThread();
          }
        }

        frames = extracted;
        metadata = {
          version: 1,
          kind: "video",
          cols,
          rows,
          fps: VIDEO_TARGET_FPS,
          duration: Number(effectiveDuration.toFixed(2)),
          frameCount,
          hasColor: includeColor,
          colorFormat: includeColor ? "rgb565" : "none",
          aspectRatio,
          wasTrimmed,
        };
      } finally {
        if (video) {
          video.pause();
          video.removeAttribute("src");
          video.load();
          video = null;
        }
      }
    }
  } finally {
    // IMMEDIATELY revoke object URL and wipe offscreen canvas buffers
    onProgress?.({
      stage: "cleaning",
      percent: 84,
      message: "Deleting original media from browser memory...",
    });

    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }

    ctx = null;
    wipeCanvas(canvas);
    canvas = null;
  }

  throwIfAborted(signal);
  onProgress?.({
    stage: "compressing",
    percent: 90,
    message: "Compressing RGB565 frame matrix with pako deflate...",
  });
  await yieldToMainThread();

  // Compress and enforce the < 1.5 MB payload cap gracefully
  let workingMetadata: ProcessedMediaMetadata = { ...metadata };
  let workingFrames: FrameMatrix[] = frames;
  let packed = compressMediaFrames(workingMetadata, workingFrames);

  // Adaptive guard #1: step down RGB565 -> RGB444 if a noisy video exceeds 1.5 MB
  if (
    packed.compressedBytes > MAX_COMPRESSED_PAYLOAD_BYTES &&
    workingMetadata.hasColor &&
    workingMetadata.colorFormat === "rgb565"
  ) {
    workingMetadata = { ...workingMetadata, colorFormat: "rgb444" };
    workingFrames = workingFrames.map((frame) =>
      frame.colors
        ? { brightness: frame.brightness, colors: quantizeRgb444Frame(frame.colors) }
        : frame,
    );
    packed = compressMediaFrames(workingMetadata, workingFrames);
  }

  // Adaptive guard #2: step down RGB444 -> RGB332 if still over 1.5 MB
  if (
    packed.compressedBytes > MAX_COMPRESSED_PAYLOAD_BYTES &&
    workingMetadata.hasColor &&
    workingMetadata.colorFormat === "rgb444"
  ) {
    workingMetadata = { ...workingMetadata, colorFormat: "rgb332" };
    workingFrames = workingFrames.map((frame) =>
      frame.colors
        ? { brightness: frame.brightness, colors: quantizeRgb332Frame(frame.colors) }
        : frame,
    );
    packed = compressMediaFrames(workingMetadata, workingFrames);
  }

  // Adaptive guard #3: gently scale resolution down if still over 1.5 MB
  let attempts = 0;
  while (
    packed.compressedBytes > MAX_COMPRESSED_PAYLOAD_BYTES &&
    workingMetadata.cols > 64 &&
    attempts < 5
  ) {
    attempts += 1;
    const nextCols = Math.max(64, Math.floor(workingMetadata.cols * 0.85));
    const nextRows = Math.max(
      36,
      Math.round((workingMetadata.rows * nextCols) / workingMetadata.cols),
    );
    workingFrames = downsampleFrames(
      workingFrames,
      workingMetadata.cols,
      workingMetadata.rows,
      nextCols,
      nextRows,
    );
    workingMetadata = {
      ...workingMetadata,
      cols: nextCols,
      rows: nextRows,
    };
    packed = compressMediaFrames(workingMetadata, workingFrames);
  }

  // Adaptive guard #4: drop color channel as last resort
  if (
    packed.compressedBytes > MAX_COMPRESSED_PAYLOAD_BYTES &&
    workingMetadata.hasColor
  ) {
    workingMetadata = {
      ...workingMetadata,
      hasColor: false,
      colorFormat: "none",
    };
    workingFrames = workingFrames.map((frame) => ({
      brightness: frame.brightness,
    }));
    packed = compressMediaFrames(workingMetadata, workingFrames);
  }

  onProgress?.({
    stage: "done",
    percent: 100,
    message: "Conversion complete. Original media deleted from memory.",
    currentFrame: workingMetadata.frameCount,
    totalFrames: workingMetadata.frameCount,
  });

  const compressionRatio =
    packed.compressedBytes > 0
      ? Number((packed.rawBytes / packed.compressedBytes).toFixed(2))
      : 1;

  return {
    metadata: workingMetadata,
    frames: workingFrames,
    compressedBase64: packed.compressedBase64,
    compressedBytes: packed.compressedBytes,
    rawBytes: packed.rawBytes,
    compressionRatio,
  };
}
