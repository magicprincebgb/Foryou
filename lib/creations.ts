import type {
  AsciiCanvasConfig,
  AsciiColorMode,
  AsciiDensity,
  AsciiFontStyle,
} from "@/components/AsciiCanvas";
import {
  LANGUAGES,
  LANGUAGE_BY_ID,
  MAX_CUSTOM_TEXT_LENGTH,
  sanitizeLatinText,
  type TextMode,
  type TextSourceConfig,
} from "@/lib/languages";
import {
  MAX_VIDEO_FRAMES,
  decompressMediaPayload,
  type MediaKind,
} from "@/lib/mediaProcessor";

export const CREATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_CREATION_REQUEST_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_COMPRESSED_FIELD_CHARS = Math.floor(1.85 * 1024 * 1024);

const VALID_COLOR_MODES = new Set<AsciiColorMode>([
  "monochrome",
  "romantic-rose",
  "neon-cyber",
  "original",
]);

const VALID_FONT_STYLES = new Set<AsciiFontStyle>([
  "monospace",
  "bold-display",
  "typewriter",
]);

const VALID_DENSITIES = new Set<AsciiDensity>(["medium", "high", "ultra"]);

const VALID_TEXT_MODES = new Set<TextMode>(["language", "custom", "mix"]);

const CREATION_ID_REGEX = /^[A-Za-z0-9_-]{10}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const BASE64_REGEX = /^[A-Za-z0-9+/]+=*$/;

export interface CreateCreationPayload {
  mediaType: MediaKind;
  phrase: string;
  languagePreset: string;
  config: AsciiCanvasConfig;
  compressedFrameData: string;
}

export interface CreateCreationResponse {
  id: string;
  url: string;
  expiresAt: string;
}

export interface CreationRecord {
  id: string;
  mediaType: MediaKind;
  phrase: string;
  languagePreset: string;
  config: AsciiCanvasConfig;
  compressedFrameData: string;
  createdAt: string;
  expiresAt: string;
}

export type StoredFrameData = string | { compressed: string };

export interface CreationRow {
  id: string;
  media_type: MediaKind;
  phrase: string;
  language_preset: string;
  config: AsciiCanvasConfig;
  frame_data: StoredFrameData;
  created_at: string;
  expires_at: string;
}

export function isValidCreationId(id: string): boolean {
  return CREATION_ID_REGEX.test(id);
}

export type PayloadValidationResult =
  | { valid: true; data: CreateCreationPayload }
  | { valid: false; error: string; status: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates and normalizes an incoming POST /api/creations JSON payload.
 */
export function validateCreateCreationPayload(
  raw: unknown,
): PayloadValidationResult {
  if (!isRecord(raw)) {
    return { valid: false, error: "Request body must be a JSON object.", status: 400 };
  }

  // 1. mediaType
  const mediaType = raw.mediaType;
  if (mediaType !== "image" && mediaType !== "video") {
    return {
      valid: false,
      error: 'Invalid mediaType. Must be "image" or "video".',
      status: 400,
    };
  }

  // 2. phrase
  if (typeof raw.phrase !== "string" || raw.phrase.trim().length === 0) {
    return { valid: false, error: "Missing or empty phrase.", status: 400 };
  }
  const cleanPhrase = sanitizeLatinText(raw.phrase, 400);
  if (!cleanPhrase) {
    return {
      valid: false,
      error: "Phrase must contain valid English/Latin characters.",
      status: 400,
    };
  }

  // 3. languagePreset
  if (
    typeof raw.languagePreset !== "string" ||
    raw.languagePreset.trim().length === 0 ||
    raw.languagePreset.length > 64
  ) {
    return { valid: false, error: "Invalid languagePreset.", status: 400 };
  }
  const languagePreset = raw.languagePreset.trim().toLowerCase();
  if (
    languagePreset !== "custom" &&
    languagePreset !== "mix" &&
    !LANGUAGE_BY_ID.has(languagePreset)
  ) {
    return {
      valid: false,
      error: `Unknown languagePreset "${languagePreset}".`,
      status: 400,
    };
  }

  // 4. config
  if (!isRecord(raw.config)) {
    return { valid: false, error: "Missing or invalid config object.", status: 400 };
  }

  const colorMode = raw.config.colorMode as AsciiColorMode;
  if (!VALID_COLOR_MODES.has(colorMode)) {
    return { valid: false, error: "Invalid config.colorMode.", status: 400 };
  }

  const fontStyle = raw.config.fontStyle as AsciiFontStyle;
  if (!VALID_FONT_STYLES.has(fontStyle)) {
    return { valid: false, error: "Invalid config.fontStyle.", status: 400 };
  }

  const waveIntensity = raw.config.waveIntensity;
  if (
    typeof waveIntensity !== "number" ||
    !Number.isFinite(waveIntensity) ||
    waveIntensity < 0 ||
    waveIntensity > 2
  ) {
    return {
      valid: false,
      error: "config.waveIntensity must be a number between 0 and 2.",
      status: 400,
    };
  }

  const animationSpeed = raw.config.animationSpeed;
  if (
    typeof animationSpeed !== "number" ||
    !Number.isFinite(animationSpeed) ||
    animationSpeed < 0 ||
    animationSpeed > 2.5
  ) {
    return {
      valid: false,
      error: "config.animationSpeed must be a number between 0 and 2.5.",
      status: 400,
    };
  }

  let density: AsciiDensity = "high";
  if (raw.config.density !== undefined) {
    if (
      typeof raw.config.density !== "string" ||
      !VALID_DENSITIES.has(raw.config.density as AsciiDensity)
    ) {
      return { valid: false, error: "Invalid config.density.", status: 400 };
    }
    density = raw.config.density as AsciiDensity;
  }

  let contrast = 1.15;
  if (raw.config.contrast !== undefined) {
    if (
      typeof raw.config.contrast !== "number" ||
      !Number.isFinite(raw.config.contrast) ||
      raw.config.contrast < 0.8 ||
      raw.config.contrast > 1.6
    ) {
      return {
        valid: false,
        error: "config.contrast must be a number between 0.8 and 1.6.",
        status: 400,
      };
    }
    contrast = raw.config.contrast;
  }

  let brightness = 1.05;
  if (raw.config.brightness !== undefined) {
    if (
      typeof raw.config.brightness !== "number" ||
      !Number.isFinite(raw.config.brightness) ||
      raw.config.brightness < 0.8 ||
      raw.config.brightness > 1.4
    ) {
      return {
        valid: false,
        error: "config.brightness must be a number between 0.8 and 1.4.",
        status: 400,
      };
    }
    brightness = raw.config.brightness;
  }

  let backgroundColor = "#050508";
  if (raw.config.backgroundColor !== undefined) {
    if (
      typeof raw.config.backgroundColor !== "string" ||
      !HEX_COLOR_REGEX.test(raw.config.backgroundColor)
    ) {
      return {
        valid: false,
        error: "config.backgroundColor must be a 6-digit hex color.",
        status: 400,
      };
    }
    backgroundColor = raw.config.backgroundColor;
  }

  // Validate nested config.textSource
  if (!isRecord(raw.config.textSource)) {
    return {
      valid: false,
      error: "Missing or invalid config.textSource.",
      status: 400,
    };
  }

  const textMode = raw.config.textSource.mode as TextMode;
  if (!VALID_TEXT_MODES.has(textMode)) {
    return { valid: false, error: "Invalid config.textSource.mode.", status: 400 };
  }

  const textSource: TextSourceConfig = { mode: textMode };
  if (textMode === "language") {
    const langId =
      typeof raw.config.textSource.languageId === "string"
        ? raw.config.textSource.languageId.toLowerCase()
        : "english";
    textSource.languageId = LANGUAGE_BY_ID.has(langId) ? langId : "english";
  } else if (textMode === "custom") {
    const rawCustom =
      typeof raw.config.textSource.customText === "string"
        ? raw.config.textSource.customText
        : cleanPhrase;
    textSource.customText = sanitizeLatinText(rawCustom, MAX_CUSTOM_TEXT_LENGTH);
  } else if (textMode === "mix") {
    const rawMix = Array.isArray(raw.config.textSource.mixLanguageIds)
      ? raw.config.textSource.mixLanguageIds
      : [];
    const validMixIds = rawMix
      .filter((id): id is string => typeof id === "string")
      .map((id) => id.toLowerCase())
      .filter((id) => LANGUAGE_BY_ID.has(id))
      .slice(0, LANGUAGES.length);

    textSource.mixLanguageIds = validMixIds;
    if (typeof raw.config.textSource.shuffleMix === "boolean") {
      textSource.shuffleMix = raw.config.textSource.shuffleMix;
    }
    if (
      typeof raw.config.textSource.mixSeed === "number" &&
      Number.isFinite(raw.config.textSource.mixSeed)
    ) {
      textSource.mixSeed = Math.floor(raw.config.textSource.mixSeed);
    }
  }

  // 5. compressedFrameData
  if (
    typeof raw.compressedFrameData !== "string" ||
    raw.compressedFrameData.length === 0
  ) {
    return {
      valid: false,
      error: "Missing compressedFrameData.",
      status: 400,
    };
  }

  if (raw.compressedFrameData.length > MAX_COMPRESSED_FIELD_CHARS) {
    return {
      valid: false,
      error: "Compressed frame data exceeds the maximum allowed size.",
      status: 413,
    };
  }

  if (!BASE64_REGEX.test(raw.compressedFrameData)) {
    return {
      valid: false,
      error: "compressedFrameData must be valid base64.",
      status: 400,
    };
  }

  // Verify FYM1 binary integrity and bounds
  try {
    const decoded = decompressMediaPayload(raw.compressedFrameData);
    const { cols, rows, frameCount, kind } = decoded.metadata;

    if (kind !== mediaType) {
      return {
        valid: false,
        error: "mediaType does not match compressed frame header.",
        status: 400,
      };
    }

    if (cols < 1 || cols > 320 || rows < 1 || rows > 320) {
      return {
        valid: false,
        error: "Grid dimensions in compressedFrameData are out of bounds.",
        status: 400,
      };
    }

    if (frameCount < 1 || frameCount > MAX_VIDEO_FRAMES) {
      return {
        valid: false,
        error: `Frame count exceeds maximum allowed (${MAX_VIDEO_FRAMES}).`,
        status: 400,
      };
    }
  } catch {
    return {
      valid: false,
      error: "compressedFrameData could not be decompressed or has an invalid header.",
      status: 400,
    };
  }

  return {
    valid: true,
    data: {
      mediaType,
      phrase: cleanPhrase,
      languagePreset,
      config: {
        textSource,
        colorMode,
        fontStyle,
        waveIntensity,
        animationSpeed,
        density,
        contrast,
        brightness,
        backgroundColor,
      },
      compressedFrameData: raw.compressedFrameData,
    },
  };
}

export function extractCompressedFrameData(frameData: StoredFrameData): string {
  if (typeof frameData === "string") {
    return frameData;
  }
  if (
    frameData &&
    typeof frameData === "object" &&
    typeof frameData.compressed === "string"
  ) {
    return frameData.compressed;
  }
  return "";
}

export function mapRowToCreationRecord(row: CreationRow): CreationRecord {
  return {
    id: row.id,
    mediaType: row.media_type,
    phrase: row.phrase,
    languagePreset: row.language_preset,
    config: row.config,
    compressedFrameData: extractCompressedFrameData(row.frame_data),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

/**
 * Formats remaining milliseconds until link expiration into a crisp countdown string.
 */
export function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return "Expired";
  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}
