import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import {
  isValidCreationId,
  mapRowToCreationRecord,
  type CreationRecord,
  type CreationRow,
} from "@/lib/creations";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  ExpiredCreationState,
  ViewerExperience,
} from "@/components/ViewerExperience";

const SHARE_OG_TITLE = "Someone made animated ASCII art for you";
const SHARE_OG_DESCRIPTION =
  "Someone made animated ASCII art for you — view before it disappears in 24 hours";

export const metadata: Metadata = {
  title: SHARE_OG_TITLE,
  description: SHARE_OG_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "ForYou",
    title: SHARE_OG_TITLE,
    description: SHARE_OG_DESCRIPTION,
    images: [
      {
        url: "/og-logo.png",
        width: 1200,
        height: 630,
        alt: "ForYou — Animated ASCII Art",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SHARE_OG_TITLE,
    description: SHARE_OG_DESCRIPTION,
    images: ["/og-logo.png"],
  },
  robots: {
    index: false,
    follow: false,
  },
};

type LoadCreationOutcome =
  | { status: "ok"; creation: CreationRecord; initialRemainingMs: number }
  | { status: "expired"; message?: string };

async function loadCreationById(id: string): Promise<LoadCreationOutcome> {
  if (!id || !isValidCreationId(id)) {
    return { status: "expired" };
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("ascii_creations")
      .select(
        "id, media_type, phrase, language_preset, config, compressed_frame_data, created_at, expires_at",
      )
      .eq("id", id)
      .maybeSingle<CreationRow>();

    if (error) {
      console.error("[/v/[id]] Supabase fetch error:", error.message);
      return {
        status: "expired",
        message: "Unable to load this ASCII art right now.",
      };
    }

    if (!data) {
      return { status: "expired" };
    }

    const nowMs = Date.now();
    const expiresAtMs = new Date(data.expires_at).getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
      await supabase.from("ascii_creations").delete().eq("id", id);
      return { status: "expired" };
    }

    return {
      status: "ok",
      creation: mapRowToCreationRecord(data),
      initialRemainingMs: Math.max(0, expiresAtMs - nowMs),
    };
  } catch (err) {
    console.error("[/v/[id]] Unexpected error loading creation:", err);
    return { status: "expired" };
  }
}

function ViewerLoadingShell() {
  return (
    <main className="flex min-h-dvh w-full flex-col items-center justify-center gap-5 bg-[#050508] px-6 text-center">
      <Image
        src="/foryou-wordmark.png"
        alt="ForYou"
        width={1246}
        height={356}
        priority
        className="h-9 w-auto opacity-90 mix-blend-lighten"
      />
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-surface px-5 py-3.5 text-sm text-zinc-300 shadow-xl">
        <Loader2 className="h-4 w-4 animate-spin text-rose-400" />
        <span className="font-mono text-xs tracking-wider">
          Loading living typography...
        </span>
      </div>
    </main>
  );
}

async function CreationLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const outcome = await loadCreationById(id);

  if (outcome.status !== "ok") {
    return <ExpiredCreationState message={outcome.message} />;
  }

  return (
    <ViewerExperience
      creation={outcome.creation}
      initialRemainingMs={outcome.initialRemainingMs}
    />
  );
}

export default function SharedViewerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<ViewerLoadingShell />}>
      <CreationLoader params={params} />
    </Suspense>
  );
}
