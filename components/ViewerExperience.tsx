"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Clock,
  Download,
  Film,
  Hand,
  Heart,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import { decompressMediaPayload } from "@/lib/mediaProcessor";
import type { CreationRecord } from "@/lib/creations";
import {
  exportCanvasAsPng,
  exportCanvasAsVideo,
  type VideoExportProgress,
} from "@/lib/exporter";
import { AsciiCanvas } from "@/components/AsciiCanvas";

export interface ViewerExperienceProps {
  creation: CreationRecord;
  /** Server-computed initial remaining ms to guarantee zero SSR/client hydration mismatch */
  initialRemainingMs: number;
}

function formatToolbarCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return "Expired";
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `Expires in ${hours}h ${String(minutes).padStart(2, "0")}m`;
  }
  const seconds = Math.floor((remainingMs % 60_000) / 1000);
  return `Expires in ${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

export function ExpiredCreationState({
  message = "This ASCII art link has expired after 24 hours.",
}: {
  message?: string;
}) {
  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center px-6 py-16 text-center">
      <div className="flex max-w-md flex-col items-center gap-5 rounded-3xl border border-white/10 bg-surface/90 p-8 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <Link href="/" aria-label="ForYou" className="mb-1">
          <Image
            src="/foryou-wordmark.png"
            alt="ForYou"
            width={1246}
            height={356}
            priority
            className="h-8 w-auto mix-blend-lighten"
          />
        </Link>

        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/12">
          <Clock className="h-6 w-6 text-rose-400" />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs tracking-[0.2em] text-rose-400 uppercase">
            Link Expired
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            {message}
          </h1>
          <p className="text-sm leading-relaxed text-zinc-400">
            ForYou creations are designed to be private and ephemeral—every
            shared link automatically deletes itself after 24 hours.
          </p>
        </div>

        <Link
          href="/"
          className="mt-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-500/20 transition hover:from-rose-400 hover:to-pink-400"
        >
          <Heart className="h-4 w-4 fill-white" />
          Create a New One
        </Link>
      </div>
    </main>
  );
}

export function ViewerExperience({
  creation,
  initialRemainingMs,
}: ViewerExperienceProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordAbortRef = useRef<AbortController | null>(null);

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, initialRemainingMs),
  );
  const [savingImage, setSavingImage] = useState(false);
  const [imageSaved, setImageSaved] = useState(false);
  const [recordingProgress, setRecordingProgress] =
    useState<VideoExportProgress | null>(null);
  const [videoSaved, setVideoSaved] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Decode compressed FYM1 frame matrix purely on the client
  const decodedResult = useMemo(() => {
    try {
      return {
        media: decompressMediaPayload(creation.compressedFrameData),
        error: null as string | null,
      };
    } catch {
      return {
        media: null,
        error: "Could not decode this ASCII art matrix.",
      };
    }
  }, [creation.compressedFrameData]);

  // Live expiration timer
  useEffect(() => {
    const expiresAtMs = new Date(creation.expiresAt).getTime();
    const timer = window.setInterval(() => {
      setRemainingMs(Math.max(0, expiresAtMs - Date.now()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [creation.expiresAt]);

  // Abort recording if user navigates away
  useEffect(() => {
    return () => {
      recordAbortRef.current?.abort();
    };
  }, []);

  if (remainingMs <= 0) {
    return <ExpiredCreationState />;
  }

  if (!decodedResult.media) {
    return (
      <ExpiredCreationState
        message={decodedResult.error ?? "This ASCII art link is unavailable."}
      />
    );
  }

  const media = decodedResult.media;
  const safeAspect = Math.max(0.4, Math.min(2.6, media.metadata.aspectRatio || 1.5));

  async function handleSaveImage() {
    const canvas = canvasRef.current;
    if (!canvas || savingImage) return;

    setExportError(null);
    setSavingImage(true);
    try {
      await exportCanvasAsPng(canvas, creation.id);
      setImageSaved(true);
      window.setTimeout(() => setImageSaved(false), 2200);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Failed to save PNG image.",
      );
    } finally {
      setSavingImage(false);
    }
  }

  async function handleSaveVideo() {
    // Clicking again while recording cancels cleanly
    if (recordingProgress) {
      recordAbortRef.current?.abort();
      setRecordingProgress(null);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    setExportError(null);
    const controller = new AbortController();
    recordAbortRef.current = controller;

    // Use full video loop duration (clamped to 3s–6s) or a 5-second loop for photos
    const targetDurationMs =
      media.metadata.kind === "video" && media.metadata.duration > 0
        ? Math.max(3000, Math.min(6000, Math.round(media.metadata.duration * 1000)))
        : 5000;

    setRecordingProgress({
      percent: 0,
      elapsedMs: 0,
      durationMs: targetDurationMs,
      mimeType: "video/webm",
    });

    try {
      await exportCanvasAsVideo(canvas, {
        id: creation.id,
        durationMs: targetDurationMs,
        fps: 30,
        autoWaveSweep: true,
        signal: controller.signal,
        onProgress: (progress) => {
          setRecordingProgress(progress);
        },
      });
      setVideoSaved(true);
      window.setTimeout(() => setVideoSaved(false), 2400);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setExportError(
          err instanceof Error ? err.message : "Failed to record video.",
        );
      }
    } finally {
      setRecordingProgress(null);
      if (recordAbortRef.current === controller) {
        recordAbortRef.current = null;
      }
    }
  }

  return (
    <main className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden overscroll-none bg-[#050508]">
      {/* Full-Bleed Interactive ASCII Canvas */}
      <div
        className="flex h-dvh w-full items-center justify-center p-2 pb-24 sm:p-4 sm:pb-24"
      >
        <div
          style={{
            width: `min(100%, calc((100dvh - 6.5rem) * ${safeAspect}))`,
          }}
          className="mx-auto"
        >
          <AsciiCanvas
            ref={canvasRef}
            media={media}
            config={creation.config}
            className="rounded-xl border-white/[0.06] shadow-none"
            ariaLabel={`Interactive ASCII art: ${creation.phrase}`}
          />
        </div>
      </div>

      {/* Subtle Top-Left Brand Logo & Top-Center Interaction Hint */}
      <Link
        href="/"
        aria-label="ForYou Home"
        className="fixed top-4 left-4 z-20 inline-flex items-center rounded-full border border-white/10 bg-[#0b0b11]/75 px-3 py-1.5 shadow-lg backdrop-blur-md transition hover:border-white/25"
      >
        <Image
          src="/foryou-wordmark.png"
          alt="ForYou"
          width={1246}
          height={356}
          priority
          className="h-5 w-auto mix-blend-lighten"
        />
      </Link>

      <div className="pointer-events-none fixed top-4 left-1/2 z-20 hidden -translate-x-1/2 sm:block">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0b0b11]/75 px-3.5 py-1.5 text-[11px] text-zinc-300 shadow-lg backdrop-blur-md">
          <Hand className="h-3.5 w-3.5 text-rose-400" />
          <span className="whitespace-nowrap">
            Move cursor or drag to wave the letters
          </span>
        </div>
      </div>

      {/* Recording Progress / Error Toast above Toolbar */}
      {(recordingProgress || exportError) && (
        <div className="fixed bottom-24 left-1/2 z-30 w-[min(92vw,360px)] -translate-x-1/2">
          {recordingProgress ? (
            <div className="flex flex-col gap-2 rounded-2xl border border-rose-500/35 bg-[#0c0c12]/95 px-4 py-3 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-rose-200">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-400" />
                  Recording video... {recordingProgress.percent}%
                </span>
                <button
                  type="button"
                  onClick={() => recordAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-0.5 text-[11px] text-zinc-400 transition hover:text-zinc-100"
                >
                  <X className="h-3 w-3" />
                  Cancel
                </button>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-400 transition-all duration-100"
                  style={{ width: `${Math.max(4, recordingProgress.percent)}%` }}
                />
              </div>
            </div>
          ) : (
            exportError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-[#160b0f]/95 px-3.5 py-2.5 text-xs text-red-200 shadow-xl backdrop-blur-xl"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span className="flex-1">{exportError}</span>
                <button
                  type="button"
                  onClick={() => setExportError(null)}
                  aria-label="Dismiss error"
                  className="text-red-300/80 hover:text-red-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          )}
        </div>
      )}

      {/* Subtle Floating Bottom Toolbar */}
      <nav
        aria-label="Viewer actions"
        className="fixed bottom-4 left-1/2 z-20 w-[min(95vw,fit-content)] -translate-x-1/2"
      >
        <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/12 bg-[#0c0c13]/82 p-1.5 shadow-2xl shadow-black/70 backdrop-blur-xl sm:flex-nowrap sm:gap-2 sm:px-2.5">
          {/* Remaining Time Countdown */}
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 font-mono text-[11px] text-zinc-300">
            <Clock className="h-3.5 w-3.5 text-rose-400" />
            <span className="whitespace-nowrap">
              {formatToolbarCountdown(remainingMs)}
            </span>
          </div>

          <div
            aria-hidden="true"
            className="hidden h-5 w-px bg-white/10 sm:block"
          />

          {/* Save Image (PNG) */}
          <button
            type="button"
            disabled={savingImage || Boolean(recordingProgress)}
            onClick={handleSaveImage}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-medium text-zinc-100 transition hover:border-white/25 hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingImage ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-400" />
            ) : imageSaved ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Download className="h-3.5 w-3.5 text-zinc-300" />
            )}
            <span className="whitespace-nowrap">
              {imageSaved ? "Saved PNG" : "Save Image (PNG)"}
            </span>
          </button>

          {/* Save Video */}
          <button
            type="button"
            disabled={savingImage}
            onClick={handleSaveVideo}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
              recordingProgress
                ? "border-rose-500/50 bg-rose-500/20 text-rose-200"
                : "border-white/10 bg-white/[0.05] text-zinc-100 hover:border-white/25 hover:bg-white/[0.1]"
            }`}
          >
            {recordingProgress ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-300" />
            ) : videoSaved ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Film className="h-3.5 w-3.5 text-zinc-300" />
            )}
            <span className="whitespace-nowrap">
              {recordingProgress
                ? `Recording... ${recordingProgress.percent}%`
                : videoSaved
                  ? "Video Saved"
                  : "Save Video"}
            </span>
          </button>

          {/* Create Your Own */}
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-rose-500/20 transition hover:from-rose-400 hover:to-pink-400"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="whitespace-nowrap">Create Your Own</span>
          </Link>
        </div>
      </nav>
    </main>
  );
}
