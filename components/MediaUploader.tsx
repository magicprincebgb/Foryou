"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Palette,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import {
  ACCEPTED_FILE_INPUT,
  MAX_COMPRESSED_PAYLOAD_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  VIDEO_TARGET_FPS,
  formatBytes,
  processMediaFile,
  type ProcessedMediaResult,
  type ProcessingProgress,
} from "@/lib/mediaProcessor";

export interface MediaUploaderProps {
  /** Fired when client-side extraction, memory wipe, and compression finish */
  onProcessed?: (result: ProcessedMediaResult) => void;
  /** Fired when the user clears the current matrix to upload another file */
  onReset?: () => void;
  /** Default state of quantized RGB color extraction (default: true) */
  defaultIncludeColor?: boolean;
}

/**
 * Renders a compact live preview directly from the extracted brightness/color
 * matrix (never from the original image/video, which has already been deleted).
 */
function MatrixPreviewCanvas({ result }: { result: ProcessedMediaResult }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || result.frames.length === 0) return;

    const { cols, rows, fps, kind } = result.metadata;
    canvas.width = cols;
    canvas.height = rows;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imgData = ctx.createImageData(cols, rows);
    const pixels = imgData.data;

    const drawFrame = (frameIndex: number) => {
      const frame = result.frames[frameIndex];
      if (!frame) return;
      const cellCount = cols * rows;
      const { brightness, colors } = frame;

      for (let i = 0; i < cellCount; i++) {
        const px = i * 4;
        if (colors) {
          const cIdx = i * 3;
          pixels[px] = colors[cIdx];
          pixels[px + 1] = colors[cIdx + 1];
          pixels[px + 2] = colors[cIdx + 2];
        } else {
          const lum = brightness[i];
          pixels[px] = lum;
          pixels[px + 1] = lum;
          pixels[px + 2] = lum;
        }
        pixels[px + 3] = 255;
      }

      ctx.putImageData(imgData, 0, 0);
    };

    drawFrame(0);

    if (kind !== "video" || result.frames.length <= 1) {
      return;
    }

    let current = 0;
    const intervalMs = Math.max(40, Math.round(1000 / (fps || VIDEO_TARGET_FPS)));
    const timer = window.setInterval(() => {
      current = (current + 1) % result.frames.length;
      drawFrame(current);
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [result]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Converted matrix preview"
      style={{ aspectRatio: `${result.metadata.aspectRatio}` }}
      className="max-h-44 w-auto max-w-full rounded-lg border border-white/10 bg-[#050508] [image-rendering:pixelated]"
    />
  );
}

export function MediaUploader({
  onProcessed,
  onReset,
  defaultIncludeColor = true,
}: MediaUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [includeColor, setIncludeColor] = useState<boolean>(defaultIncludeColor);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progress, setProgress] = useState<ProcessingProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedMediaResult | null>(null);

  // Cancel any in-flight work on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const clearFileInput = useCallback(() => {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }, []);

  const handleFile = useCallback(
    async (file: File | null | undefined) => {
      // Immediately clear the file input so no file handle lingers in DOM
      clearFileInput();
      if (!file) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setError(null);
      setResult(null);
      setIsProcessing(true);
      setProgress({
        stage: "validating",
        percent: 2,
        message: "Preparing local conversion...",
      });

      try {
        const processed = await processMediaFile(file, {
          includeColor,
          signal: controller.signal,
          onProgress: (nextProgress) => {
            setProgress(nextProgress);
          },
        });

        setResult(processed);
        onProcessed?.(processed);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setProgress(null);
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Something went wrong while converting your file.",
        );
        setProgress(null);
      } finally {
        // Ensure file input is wiped again after extraction completes
        clearFileInput();
        setIsProcessing(false);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [clearFileInput, includeColor, onProcessed],
  );

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0] ?? null;
    event.target.value = "";
    void handleFile(selectedFile);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isProcessing) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isProcessing) return;

    const droppedFile = event.dataTransfer.files?.[0] ?? null;
    // Clear DataTransfer buffer references right away
    event.dataTransfer.clearData();
    void handleFile(droppedFile);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    clearFileInput();
    setIsProcessing(false);
    setProgress(null);
  };

  const handleReset = () => {
    abortRef.current?.abort();
    clearFileInput();
    setResult(null);
    setProgress(null);
    setError(null);
    onReset?.();
  };

  return (
    <div className="flex w-full flex-col gap-4 rounded-2xl border border-white/10 bg-surface p-5 shadow-2xl shadow-black/40 sm:p-6">
      {/* Header + Color Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Upload Photo or Short Video
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Converted 100% in your browser into a compact typography matrix.
          </p>
        </div>

        <button
          type="button"
          disabled={isProcessing}
          onClick={() => setIncludeColor((prev) => !prev)}
          aria-pressed={includeColor}
          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
            includeColor
              ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
              : "border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
          <span>{includeColor ? "RGB565 Color: ON" : "Monochrome Only"}</span>
        </button>
      </div>

      {/* Hidden File Input */}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_FILE_INPUT}
        onChange={handleInputChange}
        disabled={isProcessing}
        className="sr-only"
        aria-label="Upload photo or video"
      />

      {/* Active Upload / Progress / Result Area */}
      {isProcessing && progress ? (
        <div className="flex flex-col gap-4 rounded-xl border border-rose-500/30 bg-[#08080c] p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-zinc-100">
              <Loader2 className="h-4 w-4 animate-spin text-rose-400" />
              <span>{progress.message}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-semibold text-rose-300">
                {progress.percent}%
              </span>
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-zinc-400 transition hover:border-white/20 hover:text-zinc-100"
              >
                <X className="h-3 w-3" />
                Cancel
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Media conversion progress"
            className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 via-pink-500 to-fuchsia-400 transition-all duration-200 ease-out"
              style={{ width: `${Math.max(4, progress.percent)}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-500">
            <span className="uppercase">Stage: {progress.stage}</span>
            {progress.totalFrames && progress.totalFrames > 1 ? (
              <span>
                Frame {progress.currentFrame ?? 0} / {progress.totalFrames} (
                {VIDEO_TARGET_FPS} FPS)
              </span>
            ) : (
              <span>Client-side offscreen canvas</span>
            )}
          </div>
        </div>
      ) : result ? (
        <div className="flex flex-col gap-4 rounded-xl border border-emerald-500/25 bg-[#08080c] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {result.metadata.kind === "video"
                    ? "Video Matrix Ready"
                    : "Photo Matrix Ready"}
                </span>
                {result.metadata.wasTrimmed && (
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-300">
                    Trimmed to {MAX_VIDEO_DURATION_SECONDS}s
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 font-mono text-xs text-zinc-400 sm:grid-cols-3">
                <div>
                  <span className="text-zinc-500">Grid: </span>
                  <span className="text-zinc-200">
                    {result.metadata.cols}×{result.metadata.rows}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Frames: </span>
                  <span className="text-zinc-200">
                    {result.metadata.frameCount}
                    {result.metadata.kind === "video"
                      ? ` @ ${result.metadata.fps}fps`
                      : ""}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Payload: </span>
                  <span
                    className={
                      result.compressedBytes <= MAX_COMPRESSED_PAYLOAD_BYTES
                        ? "text-emerald-300"
                        : "text-amber-300"
                    }
                  >
                    {formatBytes(result.compressedBytes)}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Color: </span>
                  <span className="text-zinc-200 uppercase">
                    {result.metadata.colorFormat}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500">Ratio: </span>
                  <span className="text-zinc-200">
                    {result.compressionRatio}× smaller
                  </span>
                </div>
                {result.metadata.kind === "video" && (
                  <div>
                    <span className="text-zinc-500">Clip: </span>
                    <span className="text-zinc-200">
                      {result.metadata.duration.toFixed(1)}s
                    </span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Replace Media
            </button>
          </div>

          <div className="flex flex-col items-center gap-2 rounded-lg border border-white/[0.06] bg-[#050508] p-3">
            <MatrixPreviewCanvas result={result} />
            <span className="font-mono text-[10px] text-zinc-500">
              Rendered strictly from extracted {result.metadata.cols}×
              {result.metadata.rows} matrix data
            </span>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-all focus:outline-none focus:ring-2 focus:ring-rose-500/40 ${
            isDragging
              ? "border-rose-400 bg-rose-500/[0.09]"
              : "border-white/15 bg-[#08080c] hover:border-rose-500/45 hover:bg-white/[0.02]"
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-rose-400 transition-transform group-hover:scale-105">
            <UploadCloud className="h-6 w-6" />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-medium text-zinc-100">
              Drop a photo or short video here, or{" "}
              <span className="text-rose-400 underline underline-offset-4">
                browse
              </span>
            </p>
            <p className="text-xs text-zinc-400">
              Videos longer than {MAX_VIDEO_DURATION_SECONDS}s are automatically
              trimmed to the first {MAX_VIDEO_DURATION_SECONDS} seconds.
            </p>
          </div>

          <div className="mt-1 flex flex-wrap items-center justify-center gap-2 font-mono text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1">
              <ImageIcon className="h-3.5 w-3.5 text-rose-400" />
              JPG, PNG, WebP • Max 10MB
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1">
              <Film className="h-3.5 w-3.5 text-fuchsia-400" />
              MP4, WebM, MOV • Max 25MB • ≤6s
            </span>
          </div>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Privacy Confirmation Badge */}
      <div
        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
          result
            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
            : "border-white/[0.08] bg-white/[0.03] text-zinc-300"
        }`}
      >
        <ShieldCheck
          className={`h-4 w-4 shrink-0 ${
            result ? "text-emerald-400" : "text-emerald-400/80"
          }`}
        />
        <span>
          <strong className="font-medium text-zinc-100">Privacy First:</strong>{" "}
          Original photo/video deleted immediately after conversion.
        </span>
      </div>
    </div>
  );
}
