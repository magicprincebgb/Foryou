"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  QrCode,
  Share2,
  Sparkles,
} from "lucide-react";
import { formatCountdown, type CreateCreationResponse } from "@/lib/creations";

export interface ShareLinkPanelProps {
  creation: CreateCreationResponse;
  isStale?: boolean;
}

export function ShareLinkPanel({ creation, isStale = false }: ShareLinkPanelProps) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, new Date(creation.expiresAt).getTime() - Date.now()),
  );

  // Live 1-second countdown until 24-hour expiration
  useEffect(() => {
    const expiresAtMs = new Date(creation.expiresAt).getTime();
    const timer = window.setInterval(() => {
      setRemainingMs(Math.max(0, expiresAtMs - Date.now()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [creation.expiresAt]);

  // Generate QR code locally in-browser when toggled on
  useEffect(() => {
    if (!showQr) return;
    let cancelled = false;
    QRCode.toDataURL(creation.url, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#f4f4f5",
        light: "#0b0b10",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [creation.url, showQr]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(creation.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback for older clipboards
      const el = document.createElement("textarea");
      el.value = creation.url;
      el.setAttribute("readonly", "");
      el.style.position = "absolute";
      el.style.left = "-9999px";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: "ForYou — Interactive ASCII Art",
        text: "I made an interactive 24-hour ASCII art message for you.",
        url: creation.url,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  const isExpired = remainingMs <= 0;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-300 uppercase">
          <Sparkles className="h-3.5 w-3.5" />
          <span>24-Hour Share Link Ready</span>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] ${
            isExpired
              ? "border-red-500/40 bg-red-500/15 text-red-300"
              : "border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
          }`}
        >
          <Clock className="h-3 w-3" />
          <span>
            {isExpired
              ? "Expired"
              : `Expires in ${formatCountdown(remainingMs)}`}
          </span>
        </div>
      </div>

      {isStale && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          You edited your creation after generating this link. Click{" "}
          <strong>Generate 24-Hour Link</strong> again to share your latest changes.
        </p>
      )}

      {/* URL Display + Copy */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex-1 overflow-x-auto rounded-xl border border-white/10 bg-[#07070b] px-3.5 py-2.5 font-mono text-xs text-zinc-100 select-all">
          {creation.url}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-rose-400 sm:flex-none"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowQr((prev) => !prev)}
            aria-expanded={showQr}
            title="Toggle QR code"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
              showQr
                ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                : "border-white/15 bg-white/[0.04] text-zinc-200 hover:border-white/30"
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">QR</span>
          </button>

          <button
            type="button"
            onClick={handleNativeShare}
            title="Share link"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2.5 text-xs font-medium text-zinc-200 transition hover:border-white/30"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Share</span>
          </button>

          <a
            href={`/v/${creation.id}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Open share page"
            className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] p-2.5 text-zinc-200 transition hover:border-white/30 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Optional Local QR Code Panel */}
      {showQr && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#08080d] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-4">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`QR code for ${creation.url}`}
                width={140}
                height={140}
                className="rounded-lg border border-white/10"
              />
            ) : (
              <div className="flex h-[140px] w-[140px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] font-mono text-[11px] text-zinc-500">
                Generating QR...
              </div>
            )}
            <div className="space-y-1 text-center sm:text-left">
              <p className="text-sm font-medium text-zinc-100">
                Scan to open on mobile
              </p>
              <p className="max-w-xs text-xs text-zinc-400">
                Generated locally in your browser. Automatically expires and
                deletes in {formatCountdown(remainingMs)}.
              </p>
            </div>
          </div>

          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={`foryou-qr-${creation.id}.png`}
              className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/30"
            >
              Save QR PNG
            </a>
          )}
        </div>
      )}

      <p className="text-[11px] text-zinc-400">
        Anyone with this link can view and interact with your ASCII art for 24
        hours. After expiration, the matrix is permanently deleted.
      </p>
    </div>
  );
}
