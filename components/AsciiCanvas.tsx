"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Hand,
  Minus,
  Plus,
  RotateCcw,
  Waves,
  ZoomIn,
} from "lucide-react";
import {
  ALL_LANGUAGE_IDS,
  resolvePhrases,
  type TextSourceConfig,
} from "@/lib/languages";
import {
  VIDEO_TARGET_FPS,
  type FrameMatrix,
  type ProcessedMediaMetadata,
} from "@/lib/mediaProcessor";

export type AsciiColorMode =
  | "monochrome"
  | "romantic-rose"
  | "neon-cyber"
  | "original";

export type AsciiFontStyle = "monospace" | "bold-display" | "typewriter";

export type AsciiDensity = "medium" | "high" | "ultra";

export const DENSITY_ROW_COUNTS: Readonly<Record<AsciiDensity, number>> = {
  medium: 60,
  high: 85,
  ultra: 110,
};

export interface AsciiCanvasConfig {
  /** Phrase source (single language, custom Latin text, or multi-language mix) */
  textSource: TextSourceConfig;
  /** Visual color palette mode */
  colorMode: AsciiColorMode;
  /** Clean English/Latin typography preset */
  fontStyle: AsciiFontStyle;
  /** Wave & cursor ripple intensity (0 = off, 1 = balanced, 2 = dramatic) */
  waveIntensity: number;
  /** Continuous animation speed multiplier (0 = still idle, 1 = normal, 2.5 = energetic) */
  animationSpeed: number;
  /** Typographic row density (Medium = 60, High = 85, Ultra = 110 rows live) */
  density?: AsciiDensity;
  /** Real-time contrast multiplier (0.8 to 1.6, default 1.15) */
  contrast?: number;
  /** Real-time brightness multiplier (0.8 to 1.4, default 1.05) */
  brightness?: number;
  /** Optional canvas background hex (defaults to #050508) */
  backgroundColor?: string;
}

export interface AsciiMediaData {
  metadata: ProcessedMediaMetadata;
  frames: FrameMatrix[];
}

export interface AsciiCanvasProps {
  /** Extracted aspect-true 1-frame (photo) or multi-frame (video) RGB565 buffer */
  media: AsciiMediaData;
  /** Rendering & animation configuration */
  config: AsciiCanvasConfig;
  /** Pause video playback & idle animation while keeping static render */
  paused?: boolean;
  /** Fill the parent container (e.g. 100vw x 100dvh) so zoomed art expands edge-to-edge on mobile */
  fullBleed?: boolean;
  /** Optional className applied to the outer responsive container */
  className?: string;
  /** Optional className for positioning the floating zoom HUD pill */
  zoomHudClassName?: string;
  /** Accessible label for the canvas */
  ariaLabel?: string;
}

export const DEFAULT_MIX_SEED = 42;
export const MIN_ZOOM_SCALE = 1.0;
export const MAX_ZOOM_SCALE = 8.0;
export const DOUBLE_TAP_ZOOM_SCALE = 3.5;

export const DEFAULT_ASCII_CONFIG: AsciiCanvasConfig = {
  textSource: {
    mode: "mix",
    mixLanguageIds: [...ALL_LANGUAGE_IDS],
    shuffleMix: true,
    mixSeed: DEFAULT_MIX_SEED,
  },
  colorMode: "original",
  fontStyle: "monospace",
  waveIntensity: 1,
  animationSpeed: 1,
  density: "high",
  contrast: 1.15,
  brightness: 1.05,
  backgroundColor: "#050508",
};

const EMPHASIS_WORDS = new Set([
  "LOVE",
  "YOU",
  "BHALOBASHI",
  "PYAR",
  "MOHABBAT",
  "AISHITERU",
  "SARANGHAE",
  "T'AIME",
  "AIME",
  "AMO",
  "BEHEBAK",
  "LIEBE",
  "LYUBLYU",
  "AI",
  "SEVIYORUM",
  "S'AGAPO",
  "AGAPO",
  "HOU",
  "ALSKAR",
  "ELSKER",
  "RAKASTAN",
  "KOCHAM",
  "KOKHAYU",
  "MILUJI",
  "IUBESC",
  "SZERETLEK",
  "GRA",
  "GARU",
  "DOOSET",
  "DARAM",
  "OHEV",
  "NAKUPENDA",
  "RAK",
  "YEU",
  "CINTA",
  "MAHAL",
  "KITA",
  "KADHALIKKIREN",
  "PREMISTUNNANU",
  "ALOHA",
  "FOREVER",
  "ALWAYS",
  "HEART",
  "SOUL",
  "UNIVERSE",
  "EVERYTHING",
  "MINE",
  "YOURS",
]);

const CONNECTOR_WORDS = new Set([
  "I",
  "A",
  "AN",
  "THE",
  "OF",
  "TO",
  "IN",
  "ON",
  "FOR",
  "AND",
  "&",
  "IS",
  "AM",
  "ARE",
  "MY",
  "ME",
  "JE",
  "TE",
  "TI",
  "EU",
  "YA",
  "WO",
  "NI",
  "IK",
  "VAN",
  "JAG",
  "JEG",
  "TA",
  "IA",
  "OE",
  "EGO",
  "ANA",
  "AMI",
  "ICH",
  "DICH",
  "DIG",
  "DEG",
  "EM",
  "DI",
  "DUIT",
  "HOON",
  "HAI",
  "MAIN",
  "TUMSE",
  "MUJHE",
  "KARTA",
  "NAAN",
  "NENU",
  "MINA",
  "CHAN",
  "KHUN",
  "ANH",
  "AKU",
  "SAYA",
  "KAMU",
  "RWI'N",
  "DY",
  "AGAM",
  "SINUA",
  "TEBYA",
  "TEBE",
  "CIE",
  "JOU",
  "SENI",
  "OTACH",
  "ANI",
  "WAU",
  "TOMAKE",
  "UNNAI",
  "NINNU",
]);

const WORD_SCALE_BUCKETS = [0.86, 0.94, 1.0, 1.07, 1.14] as const;

function getWordBucketIndex(word: string, wordIndex: number): number {
  const clean = word.replace(/[^A-Z0-9'&-]/g, "");
  if (!clean) return 1;
  if (EMPHASIS_WORDS.has(clean)) {
    return clean === "LOVE" || clean.length >= 6 ? 4 : 3;
  }
  if (CONNECTOR_WORDS.has(clean)) {
    return 0;
  }
  if (clean.length >= 6) return 3;
  if (clean.length >= 4) return wordIndex % 2 === 0 ? 2 : 1;
  return 1;
}

interface StreamToken {
  ch: string;
  bucket: number;
  isSeparator: boolean;
}

function buildPhraseTokenStream(phrases: readonly string[]): StreamToken[] {
  const stream: StreamToken[] = [];
  let globalWordIndex = 0;

  for (let p = 0; p < phrases.length; p++) {
    const words = phrases[p].trim().split(/\s+/).filter(Boolean);
    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      const bucket = getWordBucketIndex(word, globalWordIndex++);
      for (let c = 0; c < word.length; c++) {
        stream.push({ ch: word[c], bucket, isSeparator: false });
      }
      if (w < words.length - 1) {
        stream.push({ ch: " ", bucket: 1, isSeparator: true });
      }
    }
    stream.push({ ch: "•", bucket: 0, isSeparator: true });
  }

  if (stream.length === 0) {
    for (const ch of "I LOVE YOU•") {
      stream.push({
        ch,
        bucket: ch === " " || ch === "•" ? 0 : 3,
        isSeparator: ch === " " || ch === "•",
      });
    }
  }

  return stream;
}

interface ResolvedFonts {
  monospace: string;
  boldDisplay: string;
  typewriter: string;
}

function resolveRuntimeFonts(): ResolvedFonts {
  if (typeof window === "undefined") {
    return {
      monospace: "ui-monospace, SFMono-Regular, Menlo, monospace",
      boldDisplay: "ui-sans-serif, system-ui, sans-serif",
      typewriter: '"Courier New", "Lucida Console", ui-monospace, monospace',
    };
  }

  const rootStyles = window.getComputedStyle(document.documentElement);
  const bodyStyles = window.getComputedStyle(document.body);
  const monoVar =
    rootStyles.getPropertyValue("--font-jetbrains-mono").trim() ||
    bodyStyles.getPropertyValue("--font-jetbrains-mono").trim();
  const sansVar =
    rootStyles.getPropertyValue("--font-inter").trim() ||
    bodyStyles.getPropertyValue("--font-inter").trim();

  return {
    monospace: monoVar
      ? `${monoVar}, "JetBrains Mono", ui-monospace, monospace`
      : '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    boldDisplay: sansVar
      ? `${sansVar}, "Inter", ui-sans-serif, system-ui, sans-serif`
      : '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
    typewriter: '"Courier New", "American Typewriter", "Lucida Console", monospace',
  };
}

interface GlyphLayout {
  count: number;
  width: number;
  height: number;
  rowCount: number;
  rowHeight: number;
  /** Row start indices (length = rowCount + 1) for O(1) vertical viewport culling */
  rowStarts: Int32Array;
  fonts: string[];
  rippleFonts: string[];
  chars: string[];
  buckets: Uint8Array;
  isSep: Uint8Array;
  x: Float32Array;
  y: Float32Array;
  u: Float32Array;
  v: Float32Array;
  du: Float32Array;
  dv: Float32Array;
}

function buildNonOverlappingLayout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rowCount: number,
  fontStyle: AsciiFontStyle,
  fonts: ResolvedFonts,
  tokens: readonly StreamToken[],
): GlyphLayout {
  const rowHeight = height / rowCount;
  const baseFontPx = Math.max(4.5, rowHeight * 0.95);
  const fontFamily =
    fontStyle === "bold-display"
      ? fonts.boldDisplay
      : fontStyle === "typewriter"
        ? fonts.typewriter
        : fonts.monospace;
  const fontWeight = fontStyle === "bold-display" ? 800 : 700;
  const rippleWeight = fontStyle === "bold-display" ? 900 : 800;

  const bucketFonts = WORD_SCALE_BUCKETS.map((scale) => {
    const px = Math.max(4, Math.round(baseFontPx * scale * 2) / 2);
    return `${fontWeight} ${px}px ${fontFamily}`;
  });

  const rippleFonts = WORD_SCALE_BUCKETS.map((scale) => {
    const px = Math.max(4.5, Math.round(baseFontPx * scale * 1.14 * 2) / 2);
    return `${rippleWeight} ${px}px ${fontFamily}`;
  });

  const advanceCaches: Array<Map<string, number>> = WORD_SCALE_BUCKETS.map(
    () => new Map<string, number>(),
  );

  const getCharAdvance = (ch: string, bucket: number): number => {
    const cache = advanceCaches[bucket];
    let w = cache.get(ch);
    if (w !== undefined) return w;
    ctx.font = bucketFonts[bucket];
    if (ch === " ") {
      w = Math.max(1.5, rowHeight * 0.24);
    } else if (ch === "•") {
      w = Math.max(2.2, ctx.measureText(ch).width + 0.8);
    } else {
      w = Math.max(2.0, ctx.measureText(ch).width + 0.45);
    }
    cache.set(ch, w);
    return w;
  };

  const chars: string[] = [];
  const bucketsArr: number[] = [];
  const isSepArr: number[] = [];
  const xArr: number[] = [];
  const yArr: number[] = [];
  const uArr: number[] = [];
  const vArr: number[] = [];
  const duArr: number[] = [];
  const dvArr: number[] = [];
  const rowStarts = new Int32Array(rowCount + 1);

  const tokenLen = tokens.length;
  let tokenCursor = 0;
  const dv = rowHeight / height;

  if (tokenLen > 0) {
    for (let r = 0; r < rowCount; r++) {
      rowStarts[r] = chars.length;
      const cy = (r + 0.5) * rowHeight;
      const v = cy / height;
      let cursorX = 0;

      while (cursorX < width) {
        const token = tokens[tokenCursor % tokenLen];
        const adv = getCharAdvance(token.ch, token.bucket);

        if (cursorX + adv * 0.6 > width) {
          break;
        }

        tokenCursor += 1;

        if (token.ch !== " ") {
          const cx = cursorX + adv * 0.5;
          chars.push(token.ch);
          bucketsArr.push(token.bucket);
          isSepArr.push(token.isSeparator ? 1 : 0);
          xArr.push(cx);
          yArr.push(cy);
          uArr.push(cx / width);
          vArr.push(v);
          duArr.push(adv / width);
          dvArr.push(dv);
        }

        cursorX += adv;
      }
    }
  }
  rowStarts[rowCount] = chars.length;

  return {
    count: chars.length,
    width,
    height,
    rowCount,
    rowHeight,
    rowStarts,
    fonts: bucketFonts,
    rippleFonts,
    chars,
    buckets: Uint8Array.from(bucketsArr),
    isSep: Uint8Array.from(isSepArr),
    x: Float32Array.from(xArr),
    y: Float32Array.from(yArr),
    u: Float32Array.from(uArr),
    v: Float32Array.from(vArr),
    du: Float32Array.from(duArr),
    dv: Float32Array.from(dvArr),
  };
}

interface SampledGlyphFrame {
  frameIndex: number;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  luma: Uint8Array;
}

function sampleBilinearPoint(
  cols: number,
  rows: number,
  brightness: Uint8Array,
  colors: Uint8Array | undefined,
  u: number,
  v: number,
  out: [number, number, number, number],
): void {
  const fx = Math.max(0, Math.min(cols - 1, u * (cols - 1)));
  const fy = Math.max(0, Math.min(rows - 1, v * (rows - 1)));

  const x0 = fx | 0;
  const y0 = fy | 0;
  const x1 = x0 < cols - 1 ? x0 + 1 : x0;
  const y1 = y0 < rows - 1 ? y0 + 1 : y0;

  const tx = fx - x0;
  const ty = fy - y0;
  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  const i00 = y0 * cols + x0;
  const i10 = y0 * cols + x1;
  const i01 = y1 * cols + x0;
  const i11 = y1 * cols + x1;

  const luma =
    brightness[i00] * w00 +
    brightness[i10] * w10 +
    brightness[i01] * w01 +
    brightness[i11] * w11;

  if (colors) {
    const c00 = i00 * 3;
    const c10 = i10 * 3;
    const c01 = i01 * 3;
    const c11 = i11 * 3;
    out[0] =
      colors[c00] * w00 +
      colors[c10] * w10 +
      colors[c01] * w01 +
      colors[c11] * w11;
    out[1] =
      colors[c00 + 1] * w00 +
      colors[c10 + 1] * w10 +
      colors[c01 + 1] * w01 +
      colors[c11 + 1] * w11;
    out[2] =
      colors[c00 + 2] * w00 +
      colors[c10 + 2] * w10 +
      colors[c01 + 2] * w01 +
      colors[c11 + 2] * w11;
  } else {
    out[0] = luma;
    out[1] = luma;
    out[2] = luma;
  }
  out[3] = luma;
}

function sampleLayoutFromFrame(
  layout: GlyphLayout,
  frame: FrameMatrix,
  cols: number,
  rows: number,
  frameIndex: number,
): SampledGlyphFrame {
  const count = layout.count;
  const outR = new Uint8Array(count);
  const outG = new Uint8Array(count);
  const outB = new Uint8Array(count);
  const outLuma = new Uint8Array(count);

  const { brightness, colors } = frame;
  const { u, v, du, dv } = layout;
  const tap: [number, number, number, number] = [0, 0, 0, 0];

  for (let i = 0; i < count; i++) {
    const cu = u[i];
    const cv = v[i];
    const hdu = du[i] * 0.25;
    const hdv = dv[i] * 0.25;

    let sr = 0;
    let sg = 0;
    let sb = 0;
    let sl = 0;

    sampleBilinearPoint(cols, rows, brightness, colors, cu - hdu, cv - hdv, tap);
    sr += tap[0];
    sg += tap[1];
    sb += tap[2];
    sl += tap[3];

    sampleBilinearPoint(cols, rows, brightness, colors, cu + hdu, cv - hdv, tap);
    sr += tap[0];
    sg += tap[1];
    sb += tap[2];
    sl += tap[3];

    sampleBilinearPoint(cols, rows, brightness, colors, cu - hdu, cv + hdv, tap);
    sr += tap[0];
    sg += tap[1];
    sb += tap[2];
    sl += tap[3];

    sampleBilinearPoint(cols, rows, brightness, colors, cu + hdu, cv + hdv, tap);
    sr += tap[0];
    sg += tap[1];
    sb += tap[2];
    sl += tap[3];

    outR[i] = Math.round(sr * 0.25);
    outG[i] = Math.round(sg * 0.25);
    outB[i] = Math.round(sb * 0.25);
    outLuma[i] = Math.round(sl * 0.25);
  }

  return { frameIndex, r: outR, g: outG, b: outB, luma: outLuma };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function toneMapChannel(rawByte: number, contrast: number, brightness: number): number {
  const norm = rawByte / 255;
  let adjusted = ((norm - 0.46) * contrast + 0.46) * brightness;
  if (adjusted <= 0) return 0;
  if (adjusted > 0.9) {
    adjusted = 0.9 + (adjusted - 0.9) * 0.42;
  }
  return adjusted > 1 ? 1 : adjusted;
}

function computePhotographicColor(
  colorMode: AsciiColorMode,
  rawR: number,
  rawG: number,
  rawB: number,
  adjLuma: number,
  contrast: number,
  brightness: number,
  u: number,
  v: number,
  time: number,
  energy: number,
  shimmer: number,
  alpha: number,
): string {
  const rippleBoost = energy * 0.22 + shimmer * 0.08;
  const a = ((alpha * 100 + 0.5) | 0) * 0.01;

  if (colorMode === "original") {
    let tr = toneMapChannel(rawR, contrast, brightness);
    let tg = toneMapChannel(rawG, contrast, brightness);
    let tb = toneMapChannel(rawB, contrast, brightness);

    const gray = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
    const sat = 1.1;
    tr = gray + (tr - gray) * sat + rippleBoost * 0.35;
    tg = gray + (tg - gray) * sat + rippleBoost * 0.35;
    tb = gray + (tb - gray) * sat + rippleBoost * 0.35;

    return `rgba(${clampByte(tr * 255)},${clampByte(tg * 255)},${clampByte(tb * 255)},${a})`;
  }

  if (colorMode === "monochrome") {
    const val = clampByte(Math.min(1, adjLuma + rippleBoost * 0.35) * 255);
    return `rgba(${val},${val},${Math.min(255, val + 3)},${a})`;
  }

  if (colorMode === "romantic-rose") {
    const t = Math.min(1, adjLuma + rippleBoost * 0.3);
    const r = clampByte(Math.pow(t, 0.75) * 252);
    const g = clampByte(Math.pow(t, 1.55) * 192 + energy * 28);
    const b = clampByte(Math.pow(t, 1.45) * 198 + energy * 34);
    return `rgba(${r},${g},${b},${a})`;
  }

  const mix = 0.5 + 0.5 * Math.sin((u * 2.4 + v * 1.8) * Math.PI - time * 0.8);
  const t = Math.min(1, adjLuma + rippleBoost * 0.32);
  const baseR = (34 * (1 - mix) + 236 * mix) * t;
  const baseG = (211 * (1 - mix) + 72 * mix) * t;
  const baseB = (238 * (1 - mix) + 153 * mix) * t;
  const highlight = Math.pow(t, 2.6) * 0.35;
  const r = clampByte(baseR + (245 - baseR) * highlight);
  const g = clampByte(baseG + (245 - baseG) * highlight);
  const b = clampByte(baseB + (245 - baseB) * highlight);
  return `rgba(${r},${g},${b},${a})`;
}

interface PhysicsField {
  cols: number;
  rows: number;
  active: boolean;
  dispX: Float32Array;
  dispY: Float32Array;
  velX: Float32Array;
  velY: Float32Array;
  nextX: Float32Array;
  nextY: Float32Array;
  energy: Float32Array;
}

function createPhysicsField(aspectRatio: number): PhysicsField {
  const safeAspect = Math.max(0.4, Math.min(2.6, aspectRatio || 1.5));
  const cols = 64;
  const rows = Math.max(28, Math.min(80, Math.round(cols / safeAspect)));
  const count = cols * rows;
  return {
    cols,
    rows,
    active: false,
    dispX: new Float32Array(count),
    dispY: new Float32Array(count),
    velX: new Float32Array(count),
    velY: new Float32Array(count),
    nextX: new Float32Array(count),
    nextY: new Float32Array(count),
    energy: new Float32Array(count),
  };
}

interface CameraState {
  scale: number;
  offsetX: number;
  offsetY: number;
  targetScale: number;
  targetOffsetX: number;
  targetOffsetY: number;
  animating: boolean;
}

interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  /** Fitted artwork rectangle inside the viewport (equals full viewport when not fullBleed) */
  artX: number;
  artY: number;
  artW: number;
  artH: number;
}

function clampCameraValues(
  scale: number,
  offsetX: number,
  offsetY: number,
  metrics: ViewportMetrics,
): { scale: number; offsetX: number; offsetY: number } {
  const clampedScale = Math.max(MIN_ZOOM_SCALE, Math.min(MAX_ZOOM_SCALE, scale));
  if (clampedScale <= 1.002) {
    return { scale: 1, offsetX: 0, offsetY: 0 };
  }

  const { width, height, artX, artY, artW, artH } = metrics;
  const scaledW = artW * clampedScale;
  const scaledH = artH * clampedScale;

  let nextX: number;
  if (scaledW <= width) {
    nextX = (width - scaledW) * 0.5 - artX * clampedScale;
  } else {
    const minX = width - (artX + artW) * clampedScale;
    const maxX = -artX * clampedScale;
    nextX = Math.max(minX, Math.min(maxX, offsetX));
  }

  let nextY: number;
  if (scaledH <= height) {
    nextY = (height - scaledH) * 0.5 - artY * clampedScale;
  } else {
    const minY = height - (artY + artH) * clampedScale;
    const maxY = -artY * clampedScale;
    nextY = Math.max(minY, Math.min(maxY, offsetY));
  }

  return {
    scale: clampedScale,
    offsetX: nextX,
    offsetY: nextY,
  };
}

type TouchZoomMode = "pan" | "wave";

export const AsciiCanvas = forwardRef<HTMLCanvasElement, AsciiCanvasProps>(
  function AsciiCanvas(
    {
      media,
      config,
      paused = false,
      fullBleed = false,
      className = "",
      zoomHudClassName = "right-3 bottom-3",
      ariaLabel = "Interactive animated ASCII typography canvas",
    },
    forwardedRef,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rippleGlowCanvasRef = useRef<HTMLCanvasElement | null>(null);

    // Expose the underlying <canvas> element directly to parent / exporter
    useImperativeHandle<HTMLCanvasElement | null, HTMLCanvasElement | null>(
      forwardedRef,
      () => canvasRef.current,
      [],
    );

    const { aspectRatio, fps } = media.metadata;

    const phrases = useMemo(
      () => resolvePhrases(config.textSource),
      [config.textSource],
    );

    const tokens = useMemo(() => buildPhraseTokenStream(phrases), [phrases]);

    // Lightweight HUD UI states (only updated on rounded zoom change / toggle)
    const [hudZoom, setHudZoom] = useState<number>(1.0);
    const [isPanning, setIsPanning] = useState<boolean>(false);
    const [touchZoomMode, setTouchZoomMode] = useState<TouchZoomMode>("pan");
    const [hasInteractedZoom, setHasInteractedZoom] = useState<boolean>(false);

    const hudZoomRef = useRef<number>(1.0);
    const touchZoomModeRef = useRef<TouchZoomMode>("pan");
    const isHoveredRef = useRef<boolean>(false);

    const mediaRef = useRef<AsciiMediaData>(media);
    const configRef = useRef<AsciiCanvasConfig>(config);
    const tokensRef = useRef<StreamToken[]>(tokens);
    const pausedRef = useRef<boolean>(paused);
    const fontsRef = useRef<ResolvedFonts>(resolveRuntimeFonts());
    const physicsRef = useRef<PhysicsField>(createPhysicsField(aspectRatio));
    const layoutRef = useRef<GlyphLayout | null>(null);
    const layoutKeyRef = useRef<string>("");
    const sampledFrameRef = useRef<SampledGlyphFrame | null>(null);
    const sampledMediaRef = useRef<AsciiMediaData | null>(null);

    const sizeRef = useRef<ViewportMetrics>({
      width: 640,
      height: Math.round(640 / Math.max(0.25, aspectRatio || 1)),
      dpr: 2,
      artX: 0,
      artY: 0,
      artW: 640,
      artH: Math.round(640 / Math.max(0.25, aspectRatio || 1)),
    });

    // 60 FPS camera state stored in ref (zero React re-renders per frame)
    const cameraRef = useRef<CameraState>({
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      targetScale: 1,
      targetOffsetX: 0,
      targetOffsetY: 0,
      animating: false,
    });

    const wavePointerRef = useRef<{
      active: boolean;
      prevGridX: number;
      prevGridY: number;
      hasPrev: boolean;
    }>({
      active: false,
      prevGridX: -100,
      prevGridY: -100,
      hasPrev: false,
    });

    // Unified multi-touch & mouse gesture tracking refs
    const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(
      new Map(),
    );
    const pinchRef = useRef<{
      active: boolean;
      prevMidX: number;
      prevMidY: number;
      prevDist: number;
    }>({
      active: false,
      prevMidX: 0,
      prevMidY: 0,
      prevDist: 0,
    });
    const singleTouchRef = useRef<{
      pointerId: number | null;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      startTime: number;
      movedDist: number;
      wasPinch: boolean;
    }>({
      pointerId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      startTime: 0,
      movedDist: 0,
      wasPinch: false,
    });
    const lastTapRef = useRef<{ time: number; x: number; y: number }>({
      time: 0,
      x: 0,
      y: 0,
    });
    const mouseDragRef = useRef<{
      active: boolean;
      pointerId: number | null;
      lastX: number;
      lastY: number;
    }>({
      active: false,
      pointerId: null,
      lastX: 0,
      lastY: 0,
    });
    const lastMouseLocalRef = useRef<{ x: number; y: number } | null>(null);

    const syncHudZoom = useCallback((scale: number) => {
      const rounded = Math.round(scale * 10) / 10;
      if (rounded !== hudZoomRef.current) {
        hudZoomRef.current = rounded;
        setHudZoom(rounded);
        if (rounded > 1.0) {
          setHasInteractedZoom(true);
        }
      }
    }, []);

    useEffect(() => {
      touchZoomModeRef.current = touchZoomMode;
    }, [touchZoomMode]);

    useEffect(() => {
      mediaRef.current = media;
      sampledFrameRef.current = null;
      sampledMediaRef.current = null;
      // Reset camera cleanly when user swaps to new media
      cameraRef.current = {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        targetScale: 1,
        targetOffsetX: 0,
        targetOffsetY: 0,
        animating: false,
      };
      if (hudZoomRef.current !== 1.0) {
        hudZoomRef.current = 1.0;
        queueMicrotask(() => setHudZoom(1.0));
      }
    }, [media]);

    useEffect(() => {
      configRef.current = config;
    }, [config]);

    useEffect(() => {
      tokensRef.current = tokens;
      layoutKeyRef.current = "";
    }, [tokens]);

    useEffect(() => {
      pausedRef.current = paused;
    }, [paused]);

    useEffect(() => {
      fontsRef.current = resolveRuntimeFonts();
      layoutKeyRef.current = "";
    }, []);

    useEffect(() => {
      physicsRef.current = createPhysicsField(aspectRatio);
    }, [aspectRatio]);

    /**
     * Zooms cleanly around a canvas-local anchor point `(anchorX, anchorY)`.
     * Instant (`animate = false`) for scroll/pinch; smooth lerp (`animate = true`)
     * for buttons, double-click, double-tap, and keyboard shortcuts.
     */
    const zoomAtLocalPoint = useCallback(
      (nextScaleRaw: number, anchorX: number, anchorY: number, animate: boolean) => {
        const metrics = sizeRef.current;
        if (metrics.width <= 0 || metrics.height <= 0) return;

        const cam = cameraRef.current;
        const baseScale = animate ? cam.targetScale : cam.scale;
        const baseOffsetX = animate ? cam.targetOffsetX : cam.offsetX;
        const baseOffsetY = animate ? cam.targetOffsetY : cam.offsetY;

        const worldX = (anchorX - baseOffsetX) / baseScale;
        const worldY = (anchorY - baseOffsetY) / baseScale;

        const targetScale = Math.max(
          MIN_ZOOM_SCALE,
          Math.min(MAX_ZOOM_SCALE, nextScaleRaw),
        );
        const rawOffsetX = anchorX - worldX * targetScale;
        const rawOffsetY = anchorY - worldY * targetScale;
        const clamped = clampCameraValues(
          targetScale,
          rawOffsetX,
          rawOffsetY,
          metrics,
        );

        cam.targetScale = clamped.scale;
        cam.targetOffsetX = clamped.offsetX;
        cam.targetOffsetY = clamped.offsetY;

        if (!animate) {
          cam.scale = clamped.scale;
          cam.offsetX = clamped.offsetX;
          cam.offsetY = clamped.offsetY;
          cam.animating = false;
          syncHudZoom(clamped.scale);
        } else {
          cam.animating = true;
          syncHudZoom(clamped.scale);
        }
      },
      [syncHudZoom],
    );

    const resetZoom = useCallback(
      (animate: boolean = true) => {
        const { width, height } = sizeRef.current;
        zoomAtLocalPoint(1, width * 0.5, height * 0.5, animate);
      },
      [zoomAtLocalPoint],
    );

    const toggleQuickZoomAt = useCallback(
      (anchorX: number, anchorY: number) => {
        const cam = cameraRef.current;
        const nextScale =
          cam.targetScale > 1.15 ? MIN_ZOOM_SCALE : DOUBLE_TAP_ZOOM_SCALE;
        zoomAtLocalPoint(nextScale, anchorX, anchorY, true);
      },
      [zoomAtLocalPoint],
    );

    /**
     * Inverse coordinate mapping: converts screen `(clientX, clientY)` through the
     * active camera transform `(offsetX, offsetY, scale)` back into logical world
     * coordinates so hover/touch ripples land directly under the pointer at any zoom.
     */
    const injectWaveAtClientPoint = useCallback(
      (clientX: number, clientY: number, isPulse: boolean) => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const canvasX = clientX - rect.left;
        const canvasY = clientY - rect.top;

        // During export lock, map directly in 1x space; otherwise inverse-map camera
        const isExporting = canvas.dataset.foryouExport === "1";
        const cam = cameraRef.current;
        const activeScale = isExporting ? 1 : cam.scale;
        const activeOffsetX = isExporting ? 0 : cam.offsetX;
        const activeOffsetY = isExporting ? 0 : cam.offsetY;

        const worldX = (canvasX - activeOffsetX) / activeScale;
        const worldY = (canvasY - activeOffsetY) / activeScale;

        const { artX, artY, artW, artH } = sizeRef.current;
        const field = physicsRef.current;
        const gx = ((worldX - artX) / Math.max(1, artW)) * field.cols;
        const gy = ((worldY - artY) / Math.max(1, artH)) * field.rows;

        const ptr = wavePointerRef.current;
        const moveDx = ptr.hasPrev ? gx - ptr.prevGridX : 0;
        const moveDy = ptr.hasPrev ? gy - ptr.prevGridY : 0;

        ptr.active = true;
        ptr.prevGridX = gx;
        ptr.prevGridY = gy;
        ptr.hasPrev = true;

        field.active = true;

        const intensity = Math.max(0.15, configRef.current.waveIntensity);
        const baseRadius = Math.max(6.5, Math.min(field.cols, field.rows) * 0.2);
        // Scale ripple footprint gently when zoomed in so individual words ripple crisply
        const radius = Math.max(3.2, baseRadius / Math.pow(activeScale, 0.55));
        const radiusSq = radius * radius;
        const speed = Math.min(8, Math.hypot(moveDx, moveDy));
        const pulseBoost = isPulse ? 2.0 : 1;

        const minX = Math.max(0, Math.floor(gx - radius));
        const maxX = Math.min(field.cols - 1, Math.ceil(gx + radius));
        const minY = Math.max(0, Math.floor(gy - radius));
        const maxY = Math.min(field.rows - 1, Math.ceil(gy + radius));

        for (let y = minY; y <= maxY; y++) {
          const dy = y + 0.5 - gy;
          const dySq = dy * dy;
          const rowBase = y * field.cols;

          for (let x = minX; x <= maxX; x++) {
            const dx = x + 0.5 - gx;
            const distSq = dx * dx + dySq;
            if (distSq >= radiusSq) continue;

            const dist = Math.sqrt(distSq);
            const falloff = (1 - dist / radius) * (1 - dist / radius);
            const idx = rowBase + x;

            const invDist = dist > 0.001 ? 1 / dist : 0;
            const radialStrength = (18 + speed * 5.2) * intensity * pulseBoost * falloff;
            const wakeStrength = 10 * intensity * falloff;

            field.velX[idx] += dx * invDist * radialStrength + moveDx * wakeStrength;
            field.velY[idx] += dy * invDist * radialStrength + moveDy * wakeStrength;

            const maxVel = 160 * intensity;
            if (field.velX[idx] > maxVel) field.velX[idx] = maxVel;
            else if (field.velX[idx] < -maxVel) field.velX[idx] = -maxVel;
            if (field.velY[idx] > maxVel) field.velY[idx] = maxVel;
            else if (field.velY[idx] < -maxVel) field.velY[idx] = -maxVel;

            const nextEnergy = field.energy[idx] + falloff * (isPulse ? 1.0 : 0.72);
            field.energy[idx] = nextEnergy > 1 ? 1 : nextEnergy;
          }
        }
      },
      [],
    );

    // Unified Pointer Events: PC Mouse Hover/Pan + Mobile 1-Finger & 2-Finger Pinch/Pan
    const handlePointerDown = useCallback(
      (e: ReactPointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;

        if (e.pointerType === "touch") {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // Ignore pointer capture errors on synthetic events
          }

          activeTouchesRef.current.set(e.pointerId, { x: localX, y: localY });

          if (activeTouchesRef.current.size === 1) {
            pinchRef.current.active = false;
            singleTouchRef.current = {
              pointerId: e.pointerId,
              startX: localX,
              startY: localY,
              lastX: localX,
              lastY: localY,
              startTime: performance.now(),
              movedDist: 0,
              wasPinch: false,
            };

            const cam = cameraRef.current;
            const shouldWave =
              cam.scale <= 1.05 || touchZoomModeRef.current === "wave";
            if (shouldWave) {
              wavePointerRef.current.hasPrev = false;
              injectWaveAtClientPoint(e.clientX, e.clientY, true);
            } else {
              setIsPanning(true);
            }
          } else if (activeTouchesRef.current.size === 2) {
            const pts = Array.from(activeTouchesRef.current.values());
            const midX = (pts[0].x + pts[1].x) * 0.5;
            const midY = (pts[0].y + pts[1].y) * 0.5;
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

            pinchRef.current = {
              active: true,
              prevMidX: midX,
              prevMidY: midY,
              prevDist: dist,
            };
            singleTouchRef.current.wasPinch = true;
            wavePointerRef.current.active = false;
            wavePointerRef.current.hasPrev = false;
            setIsPanning(true);
          }
          return;
        }

        // Mouse / Pen
        lastMouseLocalRef.current = { x: localX, y: localY };
        if (e.button !== 0) return;

        const cam = cameraRef.current;
        if (cam.scale > 1.02) {
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture failures
          }
          mouseDragRef.current = {
            active: true,
            pointerId: e.pointerId,
            lastX: localX,
            lastY: localY,
          };
          wavePointerRef.current.hasPrev = false;
          setIsPanning(true);
        } else {
          wavePointerRef.current.hasPrev = false;
          injectWaveAtClientPoint(e.clientX, e.clientY, true);
        }
      },
      [injectWaveAtClientPoint],
    );

    const handlePointerMove = useCallback(
      (e: ReactPointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;

        if (e.pointerType === "touch") {
          if (!activeTouchesRef.current.has(e.pointerId)) return;
          activeTouchesRef.current.set(e.pointerId, { x: localX, y: localY });

          // 2-Finger Simultaneous Pinch & Pan around finger midpoint
          if (activeTouchesRef.current.size === 2 && pinchRef.current.active) {
            const pts = Array.from(activeTouchesRef.current.values());
            const midX = (pts[0].x + pts[1].x) * 0.5;
            const midY = (pts[0].y + pts[1].y) * 0.5;
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);

            const prev = pinchRef.current;
            const ratio = prev.prevDist > 8 ? dist / prev.prevDist : 1;
            const cam = cameraRef.current;
            const metrics = sizeRef.current;

            const worldX = (prev.prevMidX - cam.offsetX) / cam.scale;
            const worldY = (prev.prevMidY - cam.offsetY) / cam.scale;
            const nextScale = Math.max(
              MIN_ZOOM_SCALE,
              Math.min(MAX_ZOOM_SCALE, cam.scale * ratio),
            );
            const rawOffsetX = midX - worldX * nextScale;
            const rawOffsetY = midY - worldY * nextScale;
            const clamped = clampCameraValues(
              nextScale,
              rawOffsetX,
              rawOffsetY,
              metrics,
            );

            cam.scale = clamped.scale;
            cam.offsetX = clamped.offsetX;
            cam.offsetY = clamped.offsetY;
            cam.targetScale = clamped.scale;
            cam.targetOffsetX = clamped.offsetX;
            cam.targetOffsetY = clamped.offsetY;
            cam.animating = false;
            syncHudZoom(clamped.scale);

            prev.prevMidX = midX;
            prev.prevMidY = midY;
            prev.prevDist = dist;
            return;
          }

          // Smart 1-Finger Interaction
          if (
            activeTouchesRef.current.size === 1 &&
            singleTouchRef.current.pointerId === e.pointerId
          ) {
            const st = singleTouchRef.current;
            const dx = localX - st.lastX;
            const dy = localY - st.lastY;
            st.movedDist += Math.hypot(dx, dy);
            st.lastX = localX;
            st.lastY = localY;

            const cam = cameraRef.current;
            if (cam.scale > 1.05 && touchZoomModeRef.current === "pan") {
              const clamped = clampCameraValues(
                cam.scale,
                cam.offsetX + dx,
                cam.offsetY + dy,
                sizeRef.current,
              );
              cam.offsetX = clamped.offsetX;
              cam.offsetY = clamped.offsetY;
              cam.targetOffsetX = clamped.offsetX;
              cam.targetOffsetY = clamped.offsetY;
              cam.animating = false;
            } else {
              injectWaveAtClientPoint(e.clientX, e.clientY, false);
            }
          }
          return;
        }

        // PC Mouse / Pen
        lastMouseLocalRef.current = { x: localX, y: localY };

        if (
          mouseDragRef.current.active &&
          mouseDragRef.current.pointerId === e.pointerId
        ) {
          const dx = localX - mouseDragRef.current.lastX;
          const dy = localY - mouseDragRef.current.lastY;
          mouseDragRef.current.lastX = localX;
          mouseDragRef.current.lastY = localY;

          const cam = cameraRef.current;
          const clamped = clampCameraValues(
            cam.scale,
            cam.offsetX + dx,
            cam.offsetY + dy,
            sizeRef.current,
          );
          cam.offsetX = clamped.offsetX;
          cam.offsetY = clamped.offsetY;
          cam.targetOffsetX = clamped.offsetX;
          cam.targetOffsetY = clamped.offsetY;
          cam.animating = false;
          return;
        }

        // Normal mouse hover triggers liquid wave ripples at ALL zoom levels!
        injectWaveAtClientPoint(e.clientX, e.clientY, false);
      },
      [injectWaveAtClientPoint, syncHudZoom],
    );

    const handlePointerUpOrCancel = useCallback(
      (e: ReactPointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;

        if (e.pointerType === "touch") {
          const endedPos = activeTouchesRef.current.get(e.pointerId);
          activeTouchesRef.current.delete(e.pointerId);

          if (activeTouchesRef.current.size < 2) {
            pinchRef.current.active = false;
          }

          if (activeTouchesRef.current.size === 1) {
            // Smoothly hand off remaining finger so pan doesn't jump
            const [remainingId, remainingPos] = Array.from(
              activeTouchesRef.current.entries(),
            )[0];
            singleTouchRef.current = {
              pointerId: remainingId,
              startX: remainingPos.x,
              startY: remainingPos.y,
              lastX: remainingPos.x,
              lastY: remainingPos.y,
              startTime: performance.now(),
              movedDist: 99,
              wasPinch: true,
            };
          } else if (activeTouchesRef.current.size === 0) {
            const st = singleTouchRef.current;
            const now = performance.now();
            const isCleanTap =
              e.type === "pointerup" &&
              !st.wasPinch &&
              st.movedDist < 14 &&
              now - st.startTime < 280 &&
              endedPos !== undefined;

            if (isCleanTap && endedPos) {
              const prevTap = lastTapRef.current;
              const tapDeltaTime = now - prevTap.time;
              const tapDist = Math.hypot(
                endedPos.x - prevTap.x,
                endedPos.y - prevTap.y,
              );
              if (tapDeltaTime < 320 && tapDist < 40) {
                toggleQuickZoomAt(endedPos.x, endedPos.y);
                lastTapRef.current = { time: 0, x: 0, y: 0 };
              } else {
                lastTapRef.current = {
                  time: now,
                  x: endedPos.x,
                  y: endedPos.y,
                };
              }
            }

            singleTouchRef.current.pointerId = null;
            wavePointerRef.current.active = false;
            wavePointerRef.current.hasPrev = false;
            setIsPanning(false);
          }

          if (canvas && canvas.hasPointerCapture(e.pointerId)) {
            try {
              canvas.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore release failures
            }
          }
          return;
        }

        // Mouse release
        if (
          mouseDragRef.current.active &&
          mouseDragRef.current.pointerId === e.pointerId
        ) {
          mouseDragRef.current.active = false;
          mouseDragRef.current.pointerId = null;
          setIsPanning(false);
          if (canvas && canvas.hasPointerCapture(e.pointerId)) {
            try {
              canvas.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore release failures
            }
          }
        }
      },
      [toggleQuickZoomAt],
    );

    const handlePointerLeave = useCallback(() => {
      isHoveredRef.current = false;
      wavePointerRef.current.active = false;
      wavePointerRef.current.hasPrev = false;
    }, []);

    const handleDoubleClick = useCallback(
      (e: ReactMouseEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        toggleQuickZoomAt(e.clientX - rect.left, e.clientY - rect.top);
      },
      [toggleQuickZoomAt],
    );

    // Non-passive wheel (mouse scroll + trackpad pinch) & touchmove scroll prevention
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const handleWheel = (event: WheelEvent) => {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const anchorX = event.clientX - rect.left;
        const anchorY = event.clientY - rect.top;
        lastMouseLocalRef.current = { x: anchorX, y: anchorY };

        const sensitivity = event.ctrlKey ? 0.012 : 0.0018;
        const clampedDelta = Math.max(-240, Math.min(240, event.deltaY));
        const factor = Math.exp(-clampedDelta * sensitivity);

        zoomAtLocalPoint(cameraRef.current.scale * factor, anchorX, anchorY, false);
      };

      const preventScrollOnTouchMove = (event: TouchEvent) => {
        if (event.cancelable) {
          event.preventDefault();
        }
      };

      canvas.addEventListener("wheel", handleWheel, { passive: false });
      canvas.addEventListener("touchmove", preventScrollOnTouchMove, {
        passive: false,
      });

      return () => {
        canvas.removeEventListener("wheel", handleWheel);
        canvas.removeEventListener("touchmove", preventScrollOnTouchMove);
      };
    }, [zoomAtLocalPoint]);

    // Keyboard shortcuts (+, =, -, 0, Escape) when canvas container is hovered or focused
    useEffect(() => {
      const handleKeyDown = (event: KeyboardEvent) => {
        const target = event.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable)
        ) {
          return;
        }

        const container = containerRef.current;
        const isActive =
          isHoveredRef.current ||
          (container !== null &&
            (document.activeElement === container ||
              container.contains(document.activeElement)));

        if (!isActive) return;

        const { width, height } = sizeRef.current;
        const anchor = lastMouseLocalRef.current ?? {
          x: width * 0.5,
          y: height * 0.5,
        };

        if (event.key === "+" || event.key === "=") {
          event.preventDefault();
          zoomAtLocalPoint(
            cameraRef.current.targetScale * 1.4,
            anchor.x,
            anchor.y,
            true,
          );
        } else if (event.key === "-" || event.key === "_") {
          event.preventDefault();
          zoomAtLocalPoint(
            cameraRef.current.targetScale / 1.4,
            anchor.x,
            anchor.y,
            true,
          );
        } else if (event.key === "0" || event.key === "Escape") {
          if (cameraRef.current.targetScale > 1.01) {
            event.preventDefault();
            resetZoom(true);
          }
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [resetZoom, zoomAtLocalPoint]);

    // Keep canvas at full HiDPI resolution (minimum 2x backing) & fit artwork cleanly
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const updateCanvasSize = () => {
        const safeAspect = Math.max(0.35, Math.min(3.0, aspectRatio || 1));
        const rect = container.getBoundingClientRect();
        const dpr = Math.max(2, Math.min(window.devicePixelRatio || 1, 3));

        let cssWidth: number;
        let cssHeight: number;
        let artX = 0;
        let artY = 0;
        let artW: number;
        let artH: number;

        if (fullBleed) {
          cssWidth = Math.max(240, Math.floor(rect.width));
          cssHeight = Math.max(200, Math.floor(rect.height || window.innerHeight));
          const viewAspect = cssWidth / cssHeight;
          if (viewAspect > safeAspect) {
            // Viewport wider than artwork: fit full height edge-to-edge
            artH = cssHeight;
            artW = Math.round(artH * safeAspect);
            artX = Math.round((cssWidth - artW) * 0.5);
            artY = 0;
          } else {
            // Viewport taller than artwork (e.g. phone portrait + 16:9 photo): fill full width
            artW = cssWidth;
            artH = Math.round(artW / safeAspect);
            artX = 0;
            artY = Math.round((cssHeight - artH) * 0.5);
          }
        } else {
          cssWidth = Math.max(240, Math.floor(rect.width));
          cssHeight = Math.max(180, Math.round(cssWidth / safeAspect));
          artW = cssWidth;
          artH = cssHeight;
        }

        const prevSize = sizeRef.current;
        const nextMetrics: ViewportMetrics = {
          width: cssWidth,
          height: cssHeight,
          dpr,
          artX,
          artY,
          artW,
          artH,
        };
        sizeRef.current = nextMetrics;

        if (prevSize.width > 0 && prevSize.height > 0 && cameraRef.current.scale > 1) {
          const rx = cssWidth / prevSize.width;
          const ry = cssHeight / prevSize.height;
          const clamped = clampCameraValues(
            cameraRef.current.scale,
            cameraRef.current.offsetX * rx,
            cameraRef.current.offsetY * ry,
            nextMetrics,
          );
          cameraRef.current.offsetX = clamped.offsetX;
          cameraRef.current.offsetY = clamped.offsetY;
          cameraRef.current.targetOffsetX = clamped.offsetX;
          cameraRef.current.targetOffsetY = clamped.offsetY;
        }

        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(cssHeight * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;
        canvas.dataset.foryouArtRect = `${artX},${artY},${artW},${artH},${dpr}`;

        if (!rippleGlowCanvasRef.current) {
          rippleGlowCanvasRef.current = document.createElement("canvas");
        }
        const glowW = Math.max(64, Math.round(cssWidth * 0.25));
        const glowH = Math.max(48, Math.round(cssHeight * 0.25));
        if (
          rippleGlowCanvasRef.current.width !== glowW ||
          rippleGlowCanvasRef.current.height !== glowH
        ) {
          rippleGlowCanvasRef.current.width = glowW;
          rippleGlowCanvasRef.current.height = glowH;
        }
      };

      updateCanvasSize();

      const observer = new ResizeObserver(() => {
        updateCanvasSize();
      });
      observer.observe(container);
      window.addEventListener("resize", updateCanvasSize);

      return () => {
        observer.disconnect();
        window.removeEventListener("resize", updateCanvasSize);
      };
    }, [aspectRatio, fullBleed]);

    // 60 FPS HiDPI rendering, vector zoom/pan camera, viewport culling & ripple physics
    useEffect(() => {
      let rafId = 0;
      let lastTimestamp = performance.now();
      let animTime = 0;
      let videoTime = 0;

      const drawFrame = (now: number, advanceTime: boolean) => {
        const rawDt = (now - lastTimestamp) / 1000;
        if (advanceTime) {
          lastTimestamp = now;
        }
        const dt = advanceTime ? Math.min(0.033, Math.max(0.001, rawDt)) : 0;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;

        const currentMedia = mediaRef.current;
        const currentConfig = configRef.current;
        const field = physicsRef.current;
        const cam = cameraRef.current;

        const frameCount = currentMedia.frames.length;
        if (frameCount === 0) return;

        const metrics = sizeRef.current;
        const { width, height, dpr, artX, artY, artW, artH } = metrics;

        // Smooth camera lerp when animating button / double-tap / reset zooms
        if (advanceTime && cam.animating) {
          const lerpFactor = 1 - Math.exp(-14 * dt);
          cam.scale += (cam.targetScale - cam.scale) * lerpFactor;
          cam.offsetX += (cam.targetOffsetX - cam.offsetX) * lerpFactor;
          cam.offsetY += (cam.targetOffsetY - cam.offsetY) * lerpFactor;

          if (
            Math.abs(cam.targetScale - cam.scale) < 0.003 &&
            Math.abs(cam.targetOffsetX - cam.offsetX) < 0.3 &&
            Math.abs(cam.targetOffsetY - cam.offsetY) < 0.3
          ) {
            cam.scale = cam.targetScale;
            cam.offsetX = cam.targetOffsetX;
            cam.offsetY = cam.targetOffsetY;
            cam.animating = false;
          }

          const clamped = clampCameraValues(
            cam.scale,
            cam.offsetX,
            cam.offsetY,
            metrics,
          );
          cam.scale = clamped.scale;
          cam.offsetX = clamped.offsetX;
          cam.offsetY = clamped.offsetY;
          syncHudZoom(cam.scale);
        }

        const isPaused = pausedRef.current;
        const speedMult = Math.max(0, currentConfig.animationSpeed);
        const waveMult = Math.max(0, currentConfig.waveIntensity);
        const contrast = currentConfig.contrast ?? 1.15;
        const brightnessMult = currentConfig.brightness ?? 1.05;
        const density = currentConfig.density ?? "high";
        const rowCount = DENSITY_ROW_COUNTS[density] ?? 85;

        if (advanceTime && !isPaused) {
          animTime += dt * speedMult;
          if (frameCount > 1) {
            videoTime += dt;
          }
        }

        const effectiveFps = currentMedia.metadata.fps || VIDEO_TARGET_FPS;
        const frameIndex =
          frameCount > 1
            ? Math.floor(videoTime * effectiveFps) % frameCount
            : 0;
        const activeFrame = currentMedia.frames[frameIndex] ?? currentMedia.frames[0];

        // 1. Rebuild non-overlapping glyph layout only when artwork rect/density/font/text change
        const nextLayoutKey = `${artW}x${artH}|${rowCount}|${currentConfig.fontStyle}|${tokensRef.current.length}`;
        if (layoutKeyRef.current !== nextLayoutKey || !layoutRef.current) {
          layoutRef.current = buildNonOverlappingLayout(
            ctx,
            artW,
            artH,
            rowCount,
            currentConfig.fontStyle,
            fontsRef.current,
            tokensRef.current,
          );
          layoutKeyRef.current = nextLayoutKey;
          sampledFrameRef.current = null;
        }

        const layout = layoutRef.current;
        if (!layout || layout.count === 0) return;

        // 2. Bilinear area sample from RGB565 frame only when layout/media/video frame changes
        if (
          !sampledFrameRef.current ||
          sampledMediaRef.current !== currentMedia ||
          sampledFrameRef.current.frameIndex !== frameIndex
        ) {
          sampledFrameRef.current = sampleLayoutFromFrame(
            layout,
            activeFrame,
            currentMedia.metadata.cols,
            currentMedia.metadata.rows,
            frameIndex,
          );
          sampledMediaRef.current = currentMedia;
        }

        const sampled = sampledFrameRef.current;

        // 3. Update compact spring-damper physics grid (60 FPS, 0ms skip when at rest)
        const pCols = field.cols;
        const pRows = field.rows;
        const { dispX, dispY, velX, velY, nextX, nextY, energy } = field;

        if (advanceTime && field.active) {
          const stiffness = 36;
          const damping = 6.6;
          const coupling = 15;
          const energyDecay = Math.exp(-3.4 * dt);
          let anyMoving = false;

          for (let y = 0; y < pRows; y++) {
            const rowBase = y * pCols;
            const upBase = y > 0 ? rowBase - pCols : rowBase;
            const downBase = y < pRows - 1 ? rowBase + pCols : rowBase;

            for (let x = 0; x < pCols; x++) {
              const idx = rowBase + x;
              const dx = dispX[idx];
              const dy = dispY[idx];
              const vx = velX[idx];
              const vy = velY[idx];
              const en = energy[idx];

              const leftIdx = x > 0 ? idx - 1 : idx;
              const rightIdx = x < pCols - 1 ? idx + 1 : idx;
              const upIdx = upBase + x;
              const downIdx = downBase + x;

              const neighborAvgX =
                (dispX[leftIdx] + dispX[rightIdx] + dispX[upIdx] + dispX[downIdx]) * 0.25;
              const neighborAvgY =
                (dispY[leftIdx] + dispY[rightIdx] + dispY[upIdx] + dispY[downIdx]) * 0.25;

              if (
                Math.abs(dx) < 0.001 &&
                Math.abs(dy) < 0.001 &&
                Math.abs(vx) < 0.002 &&
                Math.abs(vy) < 0.002 &&
                Math.abs(neighborAvgX) < 0.001 &&
                Math.abs(neighborAvgY) < 0.001 &&
                en < 0.003
              ) {
                nextX[idx] = 0;
                nextY[idx] = 0;
                velX[idx] = 0;
                velY[idx] = 0;
                energy[idx] = 0;
                continue;
              }

              anyMoving = true;
              const ax =
                -stiffness * dx - damping * vx + coupling * (neighborAvgX - dx);
              const ay =
                -stiffness * dy - damping * vy + coupling * (neighborAvgY - dy);

              const nvx = vx + ax * dt;
              const nvy = vy + ay * dt;
              velX[idx] = nvx;
              velY[idx] = nvy;

              nextX[idx] = dx + nvx * dt;
              nextY[idx] = dy + nvy * dt;
              energy[idx] = en * energyDecay;
            }
          }

          dispX.set(nextX);
          dispY.set(nextY);
          if (!anyMoving && !wavePointerRef.current.active) {
            field.active = false;
          }
        }

        // 4. Determine active camera transform (locked cleanly to 1x during PNG/Video export)
        const isExportLocked = canvas.dataset.foryouExport === "1";
        const renderScale = isExportLocked ? 1 : cam.scale;
        const renderOffsetX = isExportLocked ? 0 : cam.offsetX;
        const renderOffsetY = isExportLocked ? 0 : cam.offsetY;

        const bgColor = currentConfig.backgroundColor || "#050508";
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);

        // Apply vector-crisp Canvas 2D zoom/pan transform
        ctx.save();
        if (renderScale > 1.0005 || renderOffsetX !== 0 || renderOffsetY !== 0) {
          ctx.translate(renderOffsetX, renderOffsetY);
          ctx.scale(renderScale, renderScale);
        }

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const physicsActive = field.active;
        const glowCanvas = rippleGlowCanvasRef.current;
        const glowCtx = physicsActive ? (glowCanvas?.getContext("2d") ?? null) : null;
        const glowScaleX = glowCanvas ? glowCanvas.width / width : 0;
        const glowScaleY = glowCanvas ? glowCanvas.height / height : 0;
        let hasRippleGlow = false;

        if (glowCtx && glowCanvas) {
          glowCtx.setTransform(1, 0, 0, 1, 0, 0);
          glowCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height);
        }

        const {
          chars,
          buckets,
          isSep,
          x: gxArr,
          y: gyArr,
          u: uArr,
          v: vArr,
          fonts: bucketFonts,
          rippleFonts,
          rowHeight,
          rowCount: layoutRowCount,
          rowStarts,
        } = layout;

        const { r: sR, g: sG, b: sB, luma: sLuma } = sampled;

        // Fast viewport culling in artwork-local space (O(1) row skipping + horizontal bounds)
        const invScale = 1 / renderScale;
        const cullMargin = rowHeight * 2.5;
        const minVisX = -renderOffsetX * invScale - artX - cullMargin;
        const maxVisX = (width - renderOffsetX) * invScale - artX + cullMargin;
        const minVisY = -renderOffsetY * invScale - artY - cullMargin;
        const maxVisY = (height - renderOffsetY) * invScale - artY + cullMargin;

        const firstRow = Math.max(0, Math.floor(minVisY / rowHeight));
        const lastRow = Math.min(layoutRowCount - 1, Math.ceil(maxVisY / rowHeight));
        const startIdx = rowStarts[firstRow] ?? 0;
        const endIdx = rowStarts[lastRow + 1] ?? layout.count;

        const idleAmpX = rowHeight * 0.14 * waveMult;
        const idleAmpY = rowHeight * 0.12 * waveMult;
        const physicsScale = Math.max(4, Math.min(artW, artH) * 0.015);
        const pColsMinus1 = pCols - 1;
        const pRowsMinus1 = pRows - 1;

        let lastFontStr = "";

        for (let i = startIdx; i < endIdx; i++) {
          const baseX = gxArr[i];
          if (baseX < minVisX || baseX > maxVisX) continue;

          const u = uArr[i];
          const v = vArr[i];

          let pxDisp = 0;
          let pyDisp = 0;
          let en = 0;

          if (physicsActive) {
            const fx = u * pColsMinus1;
            const fy = v * pRowsMinus1;
            const x0 = fx | 0;
            const y0 = fy | 0;
            const x1 = x0 < pColsMinus1 ? x0 + 1 : x0;
            const y1 = y0 < pRowsMinus1 ? y0 + 1 : y0;
            const tx = fx - x0;
            const ty = fy - y0;
            const w00 = (1 - tx) * (1 - ty);
            const w10 = tx * (1 - ty);
            const w01 = (1 - tx) * ty;
            const w11 = tx * ty;
            const i00 = y0 * pCols + x0;
            const i10 = y0 * pCols + x1;
            const i01 = y1 * pCols + x0;
            const i11 = y1 * pCols + x1;

            pxDisp =
              (dispX[i00] * w00 +
                dispX[i10] * w10 +
                dispX[i01] * w01 +
                dispX[i11] * w11) *
              physicsScale;
            pyDisp =
              (dispY[i00] * w00 +
                dispY[i10] * w10 +
                dispY[i01] * w01 +
                dispY[i11] * w11) *
              physicsScale;
            en =
              energy[i00] * w00 +
              energy[i10] * w10 +
              energy[i01] * w01 +
              energy[i11] * w11;
          }

          const adjLuma = toneMapChannel(sLuma[i], contrast, brightnessMult);
          if (adjLuma < 0.032 && en < 0.08) continue;

          const wavePhase = u * 5.0 + v * 3.0 - animTime * 1.45;
          const idleX = Math.sin(wavePhase) * idleAmpX;
          const idleY = Math.cos(u * 3.6 - v * 4.4 + animTime * 1.15) * idleAmpY;
          const shimmer =
            adjLuma > 0.68
              ? (0.5 + 0.5 * Math.sin(u * 6.5 - v * 4.0 - animTime * 2.2)) *
                (adjLuma - 0.68)
              : 0;

          const bucket = buckets[i];
          const fontStr = en > 0.22 ? rippleFonts[bucket] : bucketFonts[bucket];
          if (fontStr !== lastFontStr) {
            ctx.font = fontStr;
            lastFontStr = fontStr;
          }

          const baseAlpha = Math.min(1, 0.14 + Math.pow(adjLuma, 0.78) * 0.86 + en * 0.3);
          const alpha = isSep[i] ? baseAlpha * 0.65 : baseAlpha;

          const drawX = artX + baseX + idleX + pxDisp;
          const drawY = artY + gyArr[i] + idleY + pyDisp;

          const colorStr = computePhotographicColor(
            currentConfig.colorMode,
            sR[i],
            sG[i],
            sB[i],
            adjLuma,
            contrast,
            brightnessMult,
            u,
            v,
            animTime,
            en,
            shimmer,
            alpha,
          );

          ctx.fillStyle = colorStr;
          ctx.fillText(chars[i], drawX, drawY);

          // Tiny subtle glow ONLY on actively rippled characters (camera-aligned)
          if (glowCtx && en > 0.16) {
            hasRippleGlow = true;
            const screenX = drawX * renderScale + renderOffsetX;
            const screenY = drawY * renderScale + renderOffsetY;
            const gx = screenX * glowScaleX;
            const gy = screenY * glowScaleY;
            const gr = Math.max(1.5, rowHeight * renderScale * glowScaleX * 0.85);
            glowCtx.fillStyle = computePhotographicColor(
              currentConfig.colorMode,
              sR[i],
              sG[i],
              sB[i],
              Math.min(1, adjLuma + 0.15),
              contrast,
              brightnessMult,
              u,
              v,
              animTime,
              en,
              0,
              Math.min(0.65, en * 0.75),
            );
            glowCtx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
          }
        }

        ctx.restore();

        // Composite ripple-only glow in screen space
        if (hasRippleGlow && glowCanvas) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.34;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.filter = "blur(5px)";
          ctx.drawImage(glowCanvas, 0, 0, width, height);
          ctx.restore();
        }
      };

      const renderLoop = (now: number) => {
        rafId = window.requestAnimationFrame(renderLoop);
        drawFrame(now, true);
      };

      // Synchronous render hook used by lib/exporter.ts to capture 1x PNG/video cleanly
      const canvas = canvasRef.current;
      const handleRenderNow = () => {
        drawFrame(performance.now(), false);
      };
      canvas?.addEventListener("foryou:render-now", handleRenderNow);

      rafId = window.requestAnimationFrame(renderLoop);

      return () => {
        window.cancelAnimationFrame(rafId);
        canvas?.removeEventListener("foryou:render-now", handleRenderNow);
      };
    }, [fps, syncHudZoom]);

    const isZoomed = hudZoom > 1.0;
    const cursorClass = isZoomed
      ? isPanning
        ? "cursor-grabbing"
        : "cursor-grab"
      : "cursor-crosshair";

    return (
      <div
        ref={containerRef}
        tabIndex={0}
        onMouseEnter={() => {
          isHoveredRef.current = true;
        }}
        onMouseLeave={() => {
          isHoveredRef.current = false;
        }}
        className={`relative w-full overflow-hidden overscroll-none rounded-2xl border border-white/10 bg-[#050508] shadow-2xl shadow-black/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 ${className}`}
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={ariaLabel}
          style={{ touchAction: "none" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onPointerLeave={handlePointerLeave}
          onDoubleClick={handleDoubleClick}
          className={`block w-full touch-none select-none ${cursorClass}`}
        />

        {/* Subtle Non-Intrusive Zoom Hint on Load (desktop/tablet only so mobile stays clutter-free) */}
        {!hasInteractedZoom && !isZoomed && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden md:block">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#0a0a10]/70 px-2.5 py-1 text-[11px] text-zinc-400 backdrop-blur-md">
              <ZoomIn className="h-3 w-3 shrink-0 text-rose-400/90" />
              <span>Scroll or pinch to zoom &amp; read words</span>
            </div>
          </div>
        )}

        {/* Minimal Floating Zoom & Touch Mode HUD */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          className={`absolute z-10 flex items-center gap-1 rounded-full border border-white/12 bg-[#0a0a10]/78 p-1 text-zinc-200 shadow-lg shadow-black/50 backdrop-blur-md ${zoomHudClassName}`}
        >
          {isZoomed && (
            <>
              <button
                type="button"
                onClick={() =>
                  setTouchZoomMode((prev) => (prev === "pan" ? "wave" : "pan"))
                }
                title={
                  touchZoomMode === "pan"
                    ? "1-finger touch: Pan (click to switch to Wave)"
                    : "1-finger touch: Wave (click to switch to Pan)"
                }
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition ${
                  touchZoomMode === "wave"
                    ? "bg-rose-500/25 text-rose-200"
                    : "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]"
                }`}
              >
                {touchZoomMode === "pan" ? (
                  <>
                    <Hand className="h-3 w-3 text-zinc-300" />
                    <span>Pan</span>
                  </>
                ) : (
                  <>
                    <Waves className="h-3 w-3 text-rose-300" />
                    <span>Wave</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => resetZoom(true)}
                title="Reset zoom (0 or Esc)"
                aria-label="Reset zoom to 1x"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
              </button>

              <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-white/12" />
            </>
          )}

          <button
            type="button"
            disabled={hudZoom <= MIN_ZOOM_SCALE}
            onClick={() => {
              const { width, height } = sizeRef.current;
              zoomAtLocalPoint(
                cameraRef.current.targetScale / 1.45,
                width * 0.5,
                height * 0.5,
                true,
              );
            }}
            title="Zoom out (-)"
            aria-label="Zoom out"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Minus className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => resetZoom(true)}
            title="Click to reset zoom to 1x"
            className="min-w-[38px] rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            {hudZoom.toFixed(1)}×
          </button>

          <button
            type="button"
            disabled={hudZoom >= MAX_ZOOM_SCALE}
            onClick={() => {
              const { width, height } = sizeRef.current;
              zoomAtLocalPoint(
                cameraRef.current.targetScale * 1.45,
                width * 0.5,
                height * 0.5,
                true,
              );
            }}
            title="Zoom in (+)"
            aria-label="Zoom in"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  },
);

AsciiCanvas.displayName = "AsciiCanvas";
