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
    // If fullBleed viewport has letterbox padding around the artwork, crop PNG tightly to the artwork rect
    let sourceCanvas: HTMLCanvasElement = canvas;
    let croppedCanvas: HTMLCanvasElement | null = null;
    const artRectStr = canvas.dataset.foryouArtRect;
    if (artRectStr) {
      const [ax, ay, aw, ah, dpr] = artRectStr.split(",").map(Number);
      if (
        Number.isFinite(ax) &&
        Number.isFinite(ay) &&
        Number.isFinite(aw) &&
        Number.isFinite(ah) &&
        Number.isFinite(dpr) &&
        aw > 0 &&
        ah > 0 &&
        (ax > 0 || ay > 0)
      ) {
        const sx = Math.max(0, Math.round(ax * dpr));
        const sy = Math.max(0, Math.round(ay * dpr));
        const sw = Math.min(canvas.width - sx, Math.round(aw * dpr));
        const sh = Math.min(canvas.height - sy, Math.round(ah * dpr));
        if (sw > 0 && sh > 0) {
          croppedCanvas = document.createElement("canvas");
          croppedCanvas.width = sw;
          croppedCanvas.height = sh;
          const cropCtx = croppedCanvas.getContext("2d");
          if (cropCtx) {
            cropCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
            sourceCanvas = croppedCanvas;
          }
        }
      }
    }

    blob = await new Promise<Blob>((resolve, reject) => {
      sourceCanvas.toBlob(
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

    if (croppedCanvas) {
      croppedCanvas.width = 0;
      croppedCanvas.height = 0;
    }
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

/**
 * Records the animated HTML5 <canvas> cleanly via canvas.captureStream(30) +
 * MediaRecorder (locking the canvas to 1x full-frame) and downloads the finished file.
 */
export async function exportCanvasAsVideo(
  canvas: HTMLCanvasElement,
  options: ExportVideoOptions,
): Promise<ExportVideoResult> {
  const {
    id,
    durationMs = 5000,
    fps = 30,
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
  let stopTimeoutId = 0;
  let progressIntervalId = 0;

  const cleanup = () => {
    if (stopTimeoutId) window.clearTimeout(stopTimeoutId);
    if (progressIntervalId) window.clearInterval(progressIntervalId);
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

    stopTimeoutId = window.setTimeout(() => {
      if (recorder.state === "recording") {
        recorder.stop();
      }
    }, clampedDurationMs);
  });
}
