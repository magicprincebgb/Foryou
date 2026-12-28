"use client";

import { useEffect, useState } from "react";
import { Eye, Link2 } from "lucide-react";

interface StatsPayload {
  visits: number;
  linksGenerated: number;
}

const SESSION_VISIT_KEY = "foryou_visit_recorded_v1";

export function FooterStats() {
  const [stats, setStats] = useState<StatsPayload | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadStats = async () => {
      let alreadyCounted = false;
      try {
        alreadyCounted = window.sessionStorage.getItem(SESSION_VISIT_KEY) === "1";
        if (!alreadyCounted) {
          window.sessionStorage.setItem(SESSION_VISIT_KEY, "1");
        }
      } catch {
        // Ignore storage restrictions (e.g. strict private browsing)
      }

      try {
        const res = await fetch("/api/stats", {
          method: alreadyCounted ? "GET" : "POST",
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as Partial<StatsPayload>;
        if (
          !cancelled &&
          typeof data.visits === "number" &&
          typeof data.linksGenerated === "number"
        ) {
          setStats({
            visits: data.visits,
            linksGenerated: data.linksGenerated,
          });
        }
      } catch {
        // Keep footer silent on transient network errors
      }
    };

    void loadStats();

    // Immediately bump links count in the footer when the user generates a new link
    const handleLinkGenerated = () => {
      setStats((prev) =>
        prev
          ? { ...prev, linksGenerated: prev.linksGenerated + 1 }
          : { visits: 100, linksGenerated: 46 },
      );
    };

    window.addEventListener("foryou:link-generated", handleLinkGenerated);
    return () => {
      cancelled = true;
      window.removeEventListener("foryou:link-generated", handleLinkGenerated);
    };
  }, []);

  const visitsText = stats ? stats.visits.toLocaleString() : "100";
  const linksText = stats ? stats.linksGenerated.toLocaleString() : "45";

  return (
    <div
      aria-label="Site statistics"
      className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400"
    >
      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
        <Eye className="h-3 w-3 text-rose-400" />
        <span className="font-semibold text-zinc-200">{visitsText}</span>
        <span>visits</span>
      </span>

      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
        <Link2 className="h-3 w-3 text-rose-400" />
        <span className="font-semibold text-zinc-200">{linksText}</span>
        <span>links generated</span>
      </span>
    </div>
  );
}
