"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Contrast,
  Gauge,
  Globe,
  Grid3x3,
  Hand,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Sun,
  Type,
  Waves,
} from "lucide-react";
import {
  ALL_LANGUAGE_IDS,
  DEFAULT_LANGUAGE_ID,
  LANGUAGES,
  MAX_CUSTOM_TEXT_LENGTH,
  TOP_MIX_LANGUAGE_IDS,
  isValidLatinText,
  resolvePhrases,
  sanitizeLatinText,
  type TextMode,
  type TextSourceConfig,
} from "@/lib/languages";
import {
  compressMediaFrames,
  formatBytes,
  type ProcessedMediaResult,
} from "@/lib/mediaProcessor";
import type {
  CreateCreationPayload,
  CreateCreationResponse,
} from "@/lib/creations";
import { useFullscreenMode } from "@/lib/useFullscreenMode";
import { MediaUploader } from "@/components/MediaUploader";
import { RotatePhoneOverlay } from "@/components/RotatePhoneOverlay";
import {
  AsciiCanvas,
  DEFAULT_ASCII_CONFIG,
  DEFAULT_MIX_SEED,
  DENSITY_ROW_COUNTS,
  type AsciiCanvasConfig,
  type AsciiColorMode,
  type AsciiDensity,
  type AsciiFontStyle,
  type AsciiMediaData,
} from "@/components/AsciiCanvas";
import { ShareLinkPanel } from "@/components/ShareLinkPanel";

/**
 * Generates a luminous 3D-shaded heart matrix so the 60 FPS AsciiCanvas
 * is alive and interactive immediately before the user uploads a photo or video.
 */
function createSampleHeartMedia(): AsciiMediaData {
  // Aspect-true high-res RGB565 pixel buffer (240x160 = 1.5:1)
  const cols = 240;
  const rows = 160;
  const cellCount = cols * rows;
  const brightness = new Uint8Array(cellCount);
  const colors = new Uint8Array(cellCount * 3);

  for (let y = 0; y < rows; y++) {
    const ny = (y / (rows - 1)) * 2 - 1;
    for (let x = 0; x < cols; x++) {
      const nx = ((x / (cols - 1)) * 2 - 1) * 1.42;
      const idx = y * cols + x;

      // Implicit heart equation: (x^2 + y^2 - 1)^3 - x^2 * y^3 <= 0
      const hx = nx * 1.15;
      const hy = -ny * 1.18 - 0.14;
      const a = hx * hx + hy * hy - 1;
      const f = a * a * a - hx * hx * hy * hy * hy;

      let lum = 0;
      if (f <= 0) {
        const depth = Math.min(1, Math.pow(Math.abs(f), 0.36));
        const specDist = Math.hypot(hx + 0.36, hy - 0.36);
        const specular = Math.max(0, 1 - specDist * 1.35) * 0.42;
        lum = Math.min(255, Math.round((0.32 + depth * 0.52 + specular) * 255));
      } else {
        const halo = Math.exp(-f * 3.8);
        lum = Math.round(halo * 72);
      }

      brightness[idx] = lum;

      const cIdx = idx * 3;
      const norm = lum / 255;
      colors[cIdx] = Math.min(255, Math.round(145 + norm * 105));
      colors[cIdx + 1] = Math.min(255, Math.round(24 + Math.pow(norm, 1.45) * 155));
      colors[cIdx + 2] = Math.min(255, Math.round(72 + Math.pow(norm, 1.65) * 135));
    }
  }

  return {
    metadata: {
      version: 1,
      kind: "image",
      cols,
      rows,
      fps: 0,
      duration: 0,
      frameCount: 1,
      hasColor: true,
      colorFormat: "rgb565",
      aspectRatio: 1.5,
      wasTrimmed: false,
    },
    frames: [{ brightness, colors }],
  };
}

const COLOR_MODES: ReadonlyArray<{
  id: AsciiColorMode;
  label: string;
  swatch: string;
}> = [
  { id: "monochrome", label: "Monochrome White", swatch: "from-zinc-100 to-zinc-400" },
  { id: "romantic-rose", label: "Romantic Rose", swatch: "from-rose-400 to-red-600" },
  { id: "neon-cyber", label: "Neon Cyan / Magenta", swatch: "from-cyan-400 to-fuchsia-500" },
  { id: "original", label: "Original Colors", swatch: "from-amber-300 via-rose-400 to-indigo-400" },
];

const FONT_STYLES: ReadonlyArray<{
  id: AsciiFontStyle;
  label: string;
  sampleClass: string;
}> = [
  { id: "monospace", label: "Monospace", sampleClass: "font-mono" },
  { id: "bold-display", label: "Bold Display", sampleClass: "font-sans font-extrabold" },
  { id: "typewriter", label: "Typewriter", sampleClass: "font-mono tracking-widest" },
];

const DENSITY_OPTIONS: ReadonlyArray<{
  id: AsciiDensity;
  label: string;
  rows: number;
}> = [
  { id: "medium", label: "Medium", rows: DENSITY_ROW_COUNTS.medium },
  { id: "high", label: "High", rows: DENSITY_ROW_COUNTS.high },
  { id: "ultra", label: "Ultra", rows: DENSITY_ROW_COUNTS.ultra },
];

const TEXT_TABS: ReadonlyArray<{
  id: TextMode;
  label: string;
  icon: typeof Globe;
}> = [
  { id: "mix", label: "All Mix", icon: Sparkles },
  { id: "language", label: "Single", icon: Globe },
  { id: "custom", label: "Custom", icon: Type },
];

export function ForYouStudio() {
  const fullscreenStageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleMedia = useMemo(() => createSampleHeartMedia(), []);

  const {
    isFullscreen,
    showRotatePrompt,
    dismissRotatePrompt,
    enterFullscreen,
    exitFullscreen,
  } = useFullscreenMode(fullscreenStageRef);

  const [uploadedMedia, setUploadedMedia] = useState<ProcessedMediaResult | null>(null);
  const [paused, setPaused] = useState<boolean>(false);

  // Text source state: default to All Languages Mix (all 40 languages shuffled across canvas)
  const [textMode, setTextMode] = useState<TextMode>("mix");
  const [languageId, setLanguageId] = useState<string>(DEFAULT_LANGUAGE_ID);
  const [customText, setCustomText] = useState<string>("FOREVER & ALWAYS");
  const [mixLanguageIds, setMixLanguageIds] = useState<string[]>([
    ...ALL_LANGUAGE_IDS,
  ]);
  const [mixSeed, setMixSeed] = useState<number>(DEFAULT_MIX_SEED);
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Visual style & live clarity controls
  const [colorMode, setColorMode] = useState<AsciiColorMode>(
    DEFAULT_ASCII_CONFIG.colorMode,
  );
  const [fontStyle, setFontStyle] = useState<AsciiFontStyle>(
    DEFAULT_ASCII_CONFIG.fontStyle,
  );
  const [waveIntensity, setWaveIntensity] = useState<number>(
    DEFAULT_ASCII_CONFIG.waveIntensity,
  );
  const [animationSpeed, setAnimationSpeed] = useState<number>(
    DEFAULT_ASCII_CONFIG.animationSpeed,
  );
  const [density, setDensity] = useState<AsciiDensity>(
    DEFAULT_ASCII_CONFIG.density ?? "high",
  );
  const [contrast, setContrast] = useState<number>(
    DEFAULT_ASCII_CONFIG.contrast ?? 1.15,
  );
  const [brightness, setBrightness] = useState<number>(
    DEFAULT_ASCII_CONFIG.brightness ?? 1.05,
  );

  // Share link generation state
  const [isGeneratingLink, setIsGeneratingLink] = useState<boolean>(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<CreateCreationResponse | null>(null);
  const [generatedSignature, setGeneratedSignature] = useState<string | null>(null);

  const activeMedia: AsciiMediaData = uploadedMedia ?? sampleMedia;

  const textSource = useMemo<TextSourceConfig>(
    () => ({
      mode: textMode,
      languageId,
      customText,
      mixLanguageIds,
      shuffleMix: mixSeed > 0,
      mixSeed: mixSeed > 0 ? mixSeed : undefined,
    }),
    [textMode, languageId, customText, mixLanguageIds, mixSeed],
  );

  const canvasConfig = useMemo<AsciiCanvasConfig>(
    () => ({
      textSource,
      colorMode,
      fontStyle,
      waveIntensity,
      animationSpeed,
      density,
      contrast,
      brightness,
      backgroundColor: "#050508",
    }),
    [
      textSource,
      colorMode,
      fontStyle,
      waveIntensity,
      animationSpeed,
      density,
      contrast,
      brightness,
    ],
  );

  const currentSignature = useMemo(
    () =>
      JSON.stringify({
        mediaSig: uploadedMedia
          ? `${uploadedMedia.metadata.kind}:${uploadedMedia.compressedBytes}:${uploadedMedia.metadata.cols}x${uploadedMedia.metadata.rows}`
          : "sample-heart",
        canvasConfig,
      }),
    [uploadedMedia, canvasConfig],
  );

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return LANGUAGES;
    return LANGUAGES.filter(
      (lang) =>
        lang.name.toLowerCase().includes(q) ||
        lang.phrase.toLowerCase().includes(q) ||
        lang.region.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const sanitizedCustom = useMemo(() => sanitizeLatinText(customText), [customText]);
  const customValid = useMemo(() => isValidLatinText(customText), [customText]);

  function toggleMixLanguage(id: string) {
    setMixLanguageIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return [...prev, id];
    });
  }

  async function handleGenerateLink() {
    setShareError(null);
    setIsGeneratingLink(true);

    try {
      const compressedFrameData = uploadedMedia
        ? uploadedMedia.compressedBase64
        : compressMediaFrames(sampleMedia.metadata, sampleMedia.frames)
            .compressedBase64;

      const resolved = resolvePhrases(textSource);
      const phraseSummary = resolved.slice(0, 8).join(" / ").slice(0, 380);
      const languagePreset =
        textMode === "language"
          ? languageId
          : textMode === "custom"
            ? "custom"
            : "mix";

      const payload: CreateCreationPayload = {
        mediaType: activeMedia.metadata.kind,
        phrase: phraseSummary || "I LOVE YOU",
        languagePreset,
        config: canvasConfig,
        compressedFrameData,
      };

      const response = await fetch("/api/creations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as
        | CreateCreationResponse
        | { error?: string }
        | null;

      if (!response.ok || !body || !("id" in body)) {
        const message =
          body && "error" in body && typeof body.error === "string"
            ? body.error
            : `Failed to generate link (HTTP ${response.status}).`;
        throw new Error(message);
      }

      setGeneratedLink(body);
      setGeneratedSignature(currentSignature);
      window.dispatchEvent(new CustomEvent("foryou:link-generated"));
    } catch (err) {
      setShareError(
        err instanceof Error
          ? err.message
          : "Unable to generate 24-hour link right now.",
      );
    } finally {
      setIsGeneratingLink(false);
    }
  }

  const isLinkStale =
    generatedLink !== null &&
    generatedSignature !== null &&
    generatedSignature !== currentSignature;

  return (
    <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
      {/* LEFT (Desktop Split-Screen Sticky) / TOP (Mobile Stacked): Live Preview + 24-Hour Link Sharing */}
      <section className="flex flex-col gap-4 lg:sticky lg:top-6 lg:col-span-7">
        {/* Live Canvas HUD */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Hand className="h-3.5 w-3.5 text-rose-400" />
            <span>Hover or drag across the canvas for liquid ripples</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
              {uploadedMedia
                ? `${uploadedMedia.metadata.kind === "video" ? `${uploadedMedia.metadata.fps} FPS` : "Photo"} • ${uploadedMedia.metadata.cols}×${uploadedMedia.metadata.rows} (${DENSITY_ROW_COUNTS[density]} rows) • ${formatBytes(uploadedMedia.compressedBytes)}`
                : `Sample Heart • ${DENSITY_ROW_COUNTS[density]} rows • HiDPI`}
            </span>
            <button
              type="button"
              onClick={() => void enterFullscreen()}
              title="Full Screen Mode"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/25"
            >
              <Maximize2 className="h-3.5 w-3.5 text-rose-400" />
              <span className="hidden sm:inline">Full Screen</span>
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-surface px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/25"
            >
              {paused ? (
                <>
                  <Play className="h-3.5 w-3.5 text-rose-400" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-zinc-400" />
                  Pause
                </>
              )}
            </button>
          </div>
        </div>

        {/* Live 60 FPS ASCII Canvas (Expands smoothly to true Full Screen on click) */}
        <div
          ref={fullscreenStageRef}
          className={
            isFullscreen
              ? "fixed inset-0 z-50 h-dvh w-screen bg-[#050508]"
              : "w-full"
          }
        >
          <AsciiCanvas
            ref={canvasRef}
            media={activeMedia}
            config={canvasConfig}
            paused={paused}
            fullBleed={isFullscreen}
            className={
              isFullscreen
                ? "h-full w-full rounded-none border-0 shadow-none"
                : ""
            }
          />

          {isFullscreen && (
            <button
              type="button"
              onClick={() => void exitFullscreen()}
              title="Exit Full Screen (Esc)"
              aria-label="Exit Full Screen"
              className="fixed top-3 right-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0b0b11]/78 px-3 py-1.5 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md transition hover:border-white/30 hover:text-white"
            >
              <Minimize2 className="h-3.5 w-3.5 text-rose-400" />
              <span>Exit</span>
            </button>
          )}

          {showRotatePrompt && (
            <RotatePhoneOverlay
              onExit={() => void exitFullscreen()}
              onContinuePortrait={dismissRotatePrompt}
            />
          )}
        </div>

        {/* Primary 24-Hour Share CTA Bar */}
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-surface p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-zinc-100">
              Share Your Living Typography
            </p>
            <p className="text-xs text-zinc-400">
              Uploads only the compressed ASCII matrix—auto-deletes after 24 hours.
            </p>
          </div>

          <button
            type="button"
            disabled={isGeneratingLink}
            onClick={handleGenerateLink}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-500/20 transition hover:from-rose-400 hover:to-pink-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isGeneratingLink ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4" />
                Generate 24-Hour Link
              </>
            )}
          </button>
        </div>

        {shareError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{shareError}</span>
          </div>
        )}

        {generatedLink && (
          <ShareLinkPanel
            key={generatedLink.id}
            creation={generatedLink}
            isStale={isLinkStale}
          />
        )}
      </section>

      {/* RIGHT (Desktop Split-Screen) / BOTTOM (Mobile Stacked): Upload + Language + Style Controls */}
      <aside className="flex flex-col gap-5 lg:col-span-5">
        {/* 1. Privacy-First Media Uploader */}
        <MediaUploader
          onProcessed={(processed) => {
            setUploadedMedia(processed);
            if (processed.metadata.hasColor) {
              setColorMode("original");
            }
          }}
          onReset={() => setUploadedMedia(null)}
        />

        {/* 2. Phrase / Language / Custom / Mix Selector */}
        <section className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Phrase & Language
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                {textMode === "mix"
                  ? `${mixLanguageIds.length} of ${LANGUAGES.length} languages mixed continuously in English/Latin.`
                  : "Switch between All-Languages Mix, a single language, or custom text."}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Phrase mode"
              className="inline-flex rounded-xl border border-white/10 bg-[#08080c] p-1"
            >
              {TEXT_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = textMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setTextMode(tab.id)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "bg-rose-500/20 text-rose-200"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {textMode === "custom" ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="studio-custom-text" className="text-zinc-300">
                  Custom English / Latin phrase
                </label>
                <span className="font-mono text-zinc-400">
                  {sanitizedCustom.length}/{MAX_CUSTOM_TEXT_LENGTH}
                </span>
              </div>
              <input
                id="studio-custom-text"
                type="text"
                value={customText}
                maxLength={MAX_CUSTOM_TEXT_LENGTH}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder="e.g. YOU ARE MY UNIVERSE"
                className="w-full rounded-xl border border-white/10 bg-[#07070a] px-3.5 py-2.5 font-mono text-sm tracking-wider text-zinc-100 placeholder:text-zinc-600 focus:border-rose-500/60 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
              <div className="flex flex-col gap-2 text-xs">
                <span className={customValid ? "text-zinc-400" : "text-amber-400"}>
                  {customValid
                    ? `Active: ${sanitizedCustom}`
                    : "Enter at least one Latin letter or digit (falls back to I LOVE YOU)."}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {["FOREVER & ALWAYS", "MY EVERYTHING", "YOU ARE MY SUNSHINE"].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCustomText(preset)}
                        className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-zinc-300 transition hover:border-rose-500/40 hover:text-rose-200"
                      >
                        {preset}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${LANGUAGES.length} languages...`}
                    className="w-full rounded-xl border border-white/10 bg-[#07070a] py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-rose-500/60 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                {textMode === "mix" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMixLanguageIds([...ALL_LANGUAGE_IDS])}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[11px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
                    >
                      All {LANGUAGES.length}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMixLanguageIds([...TOP_MIX_LANGUAGE_IDS])}
                      className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[11px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
                    >
                      Top 16
                    </button>
                    <button
                      type="button"
                      onClick={() => setMixSeed((prev) => prev + 1)}
                      title="Shuffle mix order"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/20"
                    >
                      <Shuffle className="h-3 w-3" />
                      Shuffle
                    </button>
                  </div>
                )}
              </div>

              <div className="grid max-h-[240px] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredLanguages.map((lang) => {
                  const isSelected =
                    textMode === "language"
                      ? languageId === lang.id
                      : mixLanguageIds.includes(lang.id);
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        if (textMode === "language") {
                          setLanguageId(lang.id);
                        } else {
                          toggleMixLanguage(lang.id);
                        }
                      }}
                      className={`flex flex-col gap-0.5 rounded-xl border p-2.5 text-left transition ${
                        isSelected
                          ? "border-rose-500/50 bg-rose-500/[0.1] text-zinc-50"
                          : "border-white/[0.07] bg-[#0a0a0f] text-zinc-300 hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-200">
                          {lang.name}
                        </span>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                        )}
                      </div>
                      <span className="truncate font-mono text-[10px] tracking-wider text-rose-200/85">
                        {lang.phrase}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* 3. Style, Clarity & Physics Controls */}
        <section className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-surface p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-rose-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Clarity, Style & Motion
              </h2>
            </div>

            {(density !== "high" || contrast !== 1.15 || brightness !== 1.05) && (
              <button
                type="button"
                onClick={() => {
                  setDensity("high");
                  setContrast(1.15);
                  setBrightness(1.05);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          {/* Detail / Density (Live Row Count: 60 / 85 / 110) */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium tracking-wider text-zinc-400 uppercase">
                <Grid3x3 className="h-3.5 w-3.5 text-rose-400" />
                Detail / Density
              </span>
              <span className="font-mono text-zinc-400">
                {DENSITY_ROW_COUNTS[density]} rows
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DENSITY_OPTIONS.map((opt) => {
                const isActive = density === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDensity(opt.id)}
                    className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center transition ${
                      isActive
                        ? "border-rose-500/50 bg-rose-500/12 text-zinc-50"
                        : "border-white/[0.08] bg-[#0a0a0f] text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {opt.rows} rows
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Real-Time Contrast & Brightness Sliders */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="contrast-slider"
                  className="inline-flex items-center gap-1.5 font-medium text-zinc-300"
                >
                  <Contrast className="h-3.5 w-3.5 text-rose-400" />
                  Contrast
                </label>
                <span className="font-mono text-zinc-400">
                  {contrast.toFixed(2)}×
                </span>
              </div>
              <input
                id="contrast-slider"
                type="range"
                min={0.8}
                max={1.6}
                step={0.05}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-rose-500"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="brightness-slider"
                  className="inline-flex items-center gap-1.5 font-medium text-zinc-300"
                >
                  <Sun className="h-3.5 w-3.5 text-rose-400" />
                  Brightness
                </label>
                <span className="font-mono text-zinc-400">
                  {brightness.toFixed(2)}×
                </span>
              </div>
              <input
                id="brightness-slider"
                type="range"
                min={0.8}
                max={1.4}
                step={0.05}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-rose-500"
              />
            </div>
          </div>

          {/* Color Modes */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
              Color Mode
            </span>
            <div className="grid grid-cols-2 gap-2">
              {COLOR_MODES.map((item) => {
                const isActive = colorMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setColorMode(item.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                      isActive
                        ? "border-rose-500/50 bg-rose-500/12 text-zinc-50"
                        : "border-white/[0.08] bg-[#0a0a0f] text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full bg-gradient-to-br ${item.swatch}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Styles */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
              Font Style
            </span>
            <div className="grid grid-cols-3 gap-2">
              {FONT_STYLES.map((item) => {
                const isActive = fontStyle === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFontStyle(item.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center transition ${
                      isActive
                        ? "border-rose-500/50 bg-rose-500/12 text-zinc-50"
                        : "border-white/[0.08] bg-[#0a0a0f] text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    <span className={`text-sm ${item.sampleClass}`}>Aa</span>
                    <span className="text-[11px] font-medium leading-tight">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Wave Intensity Slider */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="wave-intensity-slider"
                className="inline-flex items-center gap-1.5 font-medium text-zinc-300"
              >
                <Waves className="h-3.5 w-3.5 text-rose-400" />
                Wave Intensity
              </label>
              <span className="font-mono text-zinc-400">
                {Math.round(waveIntensity * 100)}%
              </span>
            </div>
            <input
              id="wave-intensity-slider"
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={waveIntensity}
              onChange={(e) => setWaveIntensity(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-rose-500"
            />
          </div>

          {/* Animation Speed Slider */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="animation-speed-slider"
                className="inline-flex items-center gap-1.5 font-medium text-zinc-300"
              >
                <Gauge className="h-3.5 w-3.5 text-rose-400" />
                Animation Speed
              </label>
              <span className="font-mono text-zinc-400">
                {animationSpeed.toFixed(1)}×
              </span>
            </div>
            <input
              id="animation-speed-slider"
              type="range"
              min={0}
              max={2.5}
              step={0.1}
              value={animationSpeed}
              onChange={(e) => setAnimationSpeed(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/10 accent-rose-500"
            />
          </div>
        </section>
      </aside>
    </div>
  );
}
