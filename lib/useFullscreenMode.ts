"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

interface ScreenOrientationWithLock extends ScreenOrientation {
  lock?: (orientation: "landscape" | "portrait" | "any") => Promise<void>;
}

interface WebkitFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface WebkitFullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

function detectPortraitPhone(): boolean {
  if (typeof window === "undefined") return false;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const shortSide = Math.min(w, h);
  const isCoarsePointer =
    typeof window.matchMedia === "function" &&
    (window.matchMedia("(pointer: coarse)").matches ||
      window.matchMedia("(hover: none)").matches);
  const isPhoneSized = shortSide < 768 && (isCoarsePointer || w < 640);
  return isPhoneSized && h > w;
}

function getNativeFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as WebkitFullscreenDocument;
  return document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Cross-browser Full Screen hook supporting:
 * - Desktop native Fullscreen API (`requestFullscreen`)
 * - Android Chrome fullscreen + automatic landscape orientation lock
 * - iOS Safari full-viewport cinema fallback (where div `requestFullscreen` is unsupported)
 * - Live portrait-phone detection for showing a "Rotate your phone" prompt
 */
export function useFullscreenMode(targetRef: RefObject<HTMLElement | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortraitPhone, setIsPortraitPhone] = useState(false);
  const [rotateDismissed, setRotateDismissed] = useState(false);

  const updateOrientationState = useCallback(() => {
    const portraitPhone = detectPortraitPhone();
    setIsPortraitPhone(portraitPhone);
    // Reset manual dismiss once user rotates to landscape
    if (!portraitPhone) {
      setRotateDismissed(false);
    }
  }, []);

  const enterFullscreen = useCallback(async () => {
    setRotateDismissed(false);
    setIsFullscreen(true);
    updateOrientationState();

    const el = targetRef.current as WebkitFullscreenElement | null;
    if (el) {
      try {
        if (typeof el.requestFullscreen === "function") {
          await el.requestFullscreen();
        } else if (typeof el.webkitRequestFullscreen === "function") {
          await el.webkitRequestFullscreen();
        }
      } catch {
        // Fallback to CSS fixed full-viewport cinema mode (e.g. iOS Safari)
      }
    }

    // Attempt automatic landscape lock on supported mobile browsers (Android Chrome)
    if (typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 768) {
      try {
        const orientation = window.screen?.orientation as
          | ScreenOrientationWithLock
          | undefined;
        await orientation?.lock?.("landscape");
      } catch {
        // Not supported on iOS Safari / desktop; RotatePhoneOverlay guides the user instead
      }
    }
  }, [targetRef, updateOrientationState]);

  const exitFullscreen = useCallback(async () => {
    setIsFullscreen(false);
    setRotateDismissed(false);

    try {
      const orientation = window.screen?.orientation as
        | ScreenOrientationWithLock
        | undefined;
      orientation?.unlock?.();
    } catch {
      // Ignore unlock errors
    }

    if (getNativeFullscreenElement()) {
      const doc = document as WebkitFullscreenDocument;
      try {
        if (typeof document.exitFullscreen === "function") {
          await document.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === "function") {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Ignore exit errors
      }
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      void exitFullscreen();
    } else {
      void enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  // Keep state synced when user exits native fullscreen via Esc or browser chrome
  useEffect(() => {
    if (!isFullscreen) return;

    const handleFullscreenChange = () => {
      if (!getNativeFullscreenElement()) {
        // Only auto-exit if native fullscreen was previously entered and exited
        setIsFullscreen(false);
        try {
          const orientation = window.screen?.orientation as
            | ScreenOrientationWithLock
            | undefined;
          orientation?.unlock?.();
        } catch {
          // Ignore
        }
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        void exitFullscreen();
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    window.addEventListener("resize", updateOrientationState);
    window.addEventListener("orientationchange", updateOrientationState);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener(
        "webkitfullscreenchange",
        handleFullscreenChange,
      );
      window.removeEventListener("resize", updateOrientationState);
      window.removeEventListener("orientationchange", updateOrientationState);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [exitFullscreen, isFullscreen, updateOrientationState]);

  // Lock page scroll while in CSS full-viewport mode
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  return {
    isFullscreen,
    showRotatePrompt: isFullscreen && isPortraitPhone && !rotateDismissed,
    dismissRotatePrompt: () => setRotateDismissed(true),
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
  };
}
