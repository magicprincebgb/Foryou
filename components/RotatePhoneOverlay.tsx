"use client";

import { RotateCw, Smartphone, X } from "lucide-react";

export interface RotatePhoneOverlayProps {
  onExit: () => void;
  onContinuePortrait: () => void;
}

/**
 * Shown when a mobile user enters Full Screen Mode while holding their phone
 * vertically, guiding them to rotate sideways for landscape full-screen viewing.
 */
export function RotatePhoneOverlay({
  onExit,
  onContinuePortrait,
}: RotatePhoneOverlayProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate your phone to landscape"
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#050508]/94 px-6 text-center backdrop-blur-xl"
    >
      <div className="flex max-w-xs flex-col items-center gap-5 rounded-3xl border border-white/12 bg-[#0d0d14]/95 p-7 shadow-2xl shadow-black/80">
        {/* Animated Phone Rotate Icon */}
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/12">
          <Smartphone className="h-8 w-8 -rotate-90 text-rose-400 transition-transform duration-700" />
          <RotateCw className="absolute -top-1.5 -right-1.5 h-5 w-5 animate-spin text-rose-300 [animation-duration:4s]" />
        </div>

        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
            Rotate your phone
          </h2>
          <p className="text-xs leading-relaxed text-zinc-400">
            Turn your phone sideways to landscape for the full-screen
            experience.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 pt-1">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-zinc-100 transition hover:bg-white/[0.12]"
          >
            <X className="h-3.5 w-3.5" />
            Exit Full Screen
          </button>

          <button
            type="button"
            onClick={onContinuePortrait}
            className="px-3 py-1.5 text-[11px] text-zinc-500 underline underline-offset-4 transition hover:text-zinc-300"
          >
            Continue in portrait anyway
          </button>
        </div>
      </div>
    </div>
  );
}
