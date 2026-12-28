export interface VideoExportProgress {
  /** Recording progress percentage from 0 to 100 */
  percent: number;
  elapsedMs: number;
  durationMs: number;
  mimeType: string;
}

export interface ExportVideoOptions {
  /** Creation ID used in the downloaded filename (`foryou-ascii-<id>.<ext>`) */
  id: string;
  /** Recording duration in milliseconds (defaults to 5000ms) */
  durationMs?: number;
  /** Stream capture frame rate (defaults to 30 FPS) */
  fps?: number;
  /** Run a gentle automated wave sweep across the canvas during recording (default: true) */
  autoWaveSweep?: boolean;
  /** Progress callback for displaying "Recording video... X%" */
  onProgress?: (progress: VideoExportProgress) => void;
  /** Optional AbortSignal to cancel recording */
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  durationMs: number;
}

const PREFERRED_VIDEO_MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

function sanitizeFilenameSegment(id: string): string {
  const cleaned = id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  return cleaned || "creation";
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  // Allow browser download manager to grab the handle before revoking
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

/**
 * Selects the best supported MediaRecorder MIME type (MP4 if supported,
 * otherwise WebM VP9 / VP8 / WebM).
 */
export function selectBestVideoMimeType(): {
  mimeType: string;
  extension: "mp4" | "webm";
} {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Video recording is not supported in this browser.");
  }

  for (const candidate of PREFERRED_VIDEO_MIME_TYPES) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(candidate)
    ) {
      const extension = candidate.startsWith("video/mp4") ? "mp4" : "webm";
      return { mimeType: candidate, extension };
    }
  }

  return { mimeType: "video/webm", extension: "webm" };
}

function setCanvasExportLock(canvas: HTMLCanvasElement, locked: boolean): void {
  if (locked) {
    canvas.dataset.foryouExport = "1";
  } else {
    delete canvas.dataset.foryouExport;
  }
  canvas.dispatchEvent(new CustomEvent("foryou:render-now"));
}

/**
 * Captures the high-DPI <canvas> directly as a PNG via canvas.toBlob
 * and triggers an immediate file download (`foryou-ascii-<id>.png`).
 * Temporarily forces a 1x full-frame render so exports are never cropped
 * even while the user is zoomed in.
 */
export async function exportCanvasAsPng(
  canvas: HTMLCanvasElement,
  id: string,
): Promise<{ filename: string; sizeBytes: number }> {
  setCanvasExportLock(canvas, true);

  let blob: Blob;
  try {
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error("Failed to capture PNG image from canvas."));
          }
        },
        "image/png",
        1.0,
      );
    });
  } finally {
    setCanvasExportLock(canvas, false);
  }

  const filename = `foryou-ascii-${sanitizeFilenameSegment(id)}.png`;
  triggerBlobDownload(blob, filename);

  return {
    filename,
    sizeBytes: blob.size,
  };
}

function dispatchSweepEvent(
  canvas: HTMLCanvasElement,
  type: "pointermove" | "pointerleave",
  clientX: number,
  clientY: number,
): void {
  if (typeof PointerEvent !== "undefined") {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX,
        clientY,
        pointerType: "mouse",
        bubbles: true,
        cancelable: true,
      }),
    );
    return;
  }

  canvas.dispatchEvent(
    new MouseEvent(type === "pointerleave" ? "mouseleave" : "mousemove", {
      clientX,
      clientY,
      bubbles: true,
      cancelable: true,
    }),
  );
}

/**
 * Records the animated HTML5 <canvas> via canvas.captureStream(30) + MediaRecorder,
 * optionally sweeping a gentle automated wave across the canvas so the saved clip
 * feels alive even without cursor movement, then downloads the finished file.
 */
export async function exportCanvasAsVideo(
  canvas: HTMLCanvasElement,
  options: ExportVideoOptions,
): Promise<ExportVideoResult> {
  const {
    id,
    durationMs = 5000,
    fps = 30,
    autoWaveSweep = true,
    onProgress,
    signal,
  } = options;

  if (typeof canvas.captureStream !== "function") {
    throw new Error("Canvas video capture is not supported in this browser.");
  }

  if (signal?.aborted) {
    throw new DOMException("Video recording cancelled.", "AbortError");
  }

  const clampedDurationMs = Math.max(2500, Math.min(8000, Math.round(durationMs)));
  const { mimeType, extension } = selectBestVideoMimeType();

  // Force 1x full-frame rendering throughout the recording so zoomed views never crop exports
  setCanvasExportLock(canvas, true);

  const stream = canvas.captureStream(fps);

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
    });
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      setCanvasExportLock(canvas, false);
      throw err;
    }
  }

  const resolvedMimeType = recorder.mimeType || mimeType;
  const resolvedExtension: "mp4" | "webm" = resolvedMimeType.startsWith("video/mp4")
    ? "mp4"
    : extension;

  const chunks: BlobPart[] = [];
  let sweepRafId = 0;
  let stopTimeoutId = 0;
  let progressIntervalId = 0;
  let sweptActive = false;

  const cleanup = () => {
    if (sweepRafId) window.cancelAnimationFrame(sweepRafId);
    if (stopTimeoutId) window.clearTimeout(stopTimeoutId);
    if (progressIntervalId) window.clearInterval(progressIntervalId);
    if (sweptActive) {
      const rect = canvas.getBoundingClientRect();
      dispatchSweepEvent(canvas, "pointerleave", rect.left, rect.top);
      sweptActive = false;
    }
    stream.getTracks().forEach((track) => track.stop());
    setCanvasExportLock(canvas, false);
  };

  return new Promise<ExportVideoResult>((resolve, reject) => {
    const startTime = performance.now();

    const onAbort = () => {
      cleanup();
      if (recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors during abort
        }
      }
      reject(new DOMException("Video recording cancelled.", "AbortError"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      signal?.removeEventListener("abort", onAbort);
      cleanup();
      reject(new Error("An error occurred while recording the video."));
    };

    recorder.onstop = () => {
      signal?.removeEventListener("abort", onAbort);
      cleanup();

      if (signal?.aborted) {
        reject(new DOMException("Video recording cancelled.", "AbortError"));
        return;
      }

      if (chunks.length === 0) {
        reject(new Error("No video frames were captured."));
        return;
      }

      const blob = new Blob(chunks, { type: resolvedMimeType });
      const filename = `foryou-ascii-${sanitizeFilenameSegment(id)}.${resolvedExtension}`;

      onProgress?.({
        percent: 100,
        elapsedMs: clampedDurationMs,
        durationMs: clampedDurationMs,
        mimeType: resolvedMimeType,
      });

      triggerBlobDownload(blob, filename);

      resolve({
        filename,
        mimeType: resolvedMimeType,
        sizeBytes: blob.size,
        durationMs: clampedDurationMs,
      });
    };

    onProgress?.({
      percent: 0,
      elapsedMs: 0,
      durationMs: clampedDurationMs,
      mimeType: resolvedMimeType,
    });

    // Request data chunks periodically for steady memory usage
    recorder.start(250);

    // Smooth progress updates
    progressIntervalId = window.setInterval(() => {
      const elapsedMs = Math.min(clampedDurationMs, performance.now() - startTime);
      const percent = Math.min(99, Math.round((elapsedMs / clampedDurationMs) * 100));
      onProgress?.({
        percent,
        elapsedMs,
        durationMs: clampedDurationMs,
        mimeType: resolvedMimeType,
      });
    }, 65);

    // Optional gentle automated figure-8 wave sweep across the canvas during recording
    if (autoWaveSweep) {
      const sweepStartRatio = 0.1;
      const sweepEndRatio = 0.82;

      const stepSweep = (now: number) => {
        if (recorder.state !== "recording") return;
        const progress = (now - startTime) / clampedDurationMs;

        if (progress >= sweepStartRatio && progress <= sweepEndRatio) {
          const rect = canvas.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const u =
              (progress - sweepStartRatio) / (sweepEndRatio - sweepStartRatio);
            // Smooth ease-in-out figure-8 / Lissajous glide
            const nx = 0.5 + 0.34 * Math.sin(u * Math.PI * 2);
            const ny = 0.5 + 0.22 * Math.sin(u * Math.PI * 4);
            const clientX = rect.left + nx * rect.width;
            const clientY = rect.top + ny * rect.height;
            dispatchSweepEvent(canvas, "pointermove", clientX, clientY);
            sweptActive = true;
          }
        } else if (progress > sweepEndRatio && sweptActive) {
          const rect = canvas.getBoundingClientRect();
          dispatchSweepEvent(canvas, "pointerleave", rect.left, rect.top);
          sweptActive = false;
        }

        if (progress < 1) {
          sweepRafId = window.requestAnimationFrame(stepSweep);
        }
      };

      sweepRafId = window.requestAnimationFrame(stepSweep);
    }

    stopTimeoutId = window.setTimeout(() => {
      if (recorder.state === "recording") {
        recorder.stop();
      }
    }, clampedDurationMs);
  });
}
