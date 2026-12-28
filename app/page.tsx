import Image from "next/image";
import Link from "next/link";
import { LANGUAGES } from "@/lib/languages";
import { ForYouStudio } from "@/components/ForYouStudio";
import { FooterStats } from "@/components/FooterStats";

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-white/[0.07] bg-background/75 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            aria-label="ForYou Home"
            className="flex items-center transition-opacity hover:opacity-90"
          >
            <Image
              src="/foryou-wordmark.png"
              alt="ForYou"
              width={1246}
              height={356}
              priority
              className="h-8 w-auto mix-blend-lighten sm:h-9"
            />
          </Link>

          <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 font-mono text-xs text-zinc-400">
            {LANGUAGES.length} languages • 24h Ephemeral Links
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-2.5 py-6 sm:gap-7 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-2">
          <p className="font-mono text-xs tracking-[0.2em] text-rose-400 uppercase">
            foryou.magicprincebgb.tech
          </p>
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
            Turn memories into living{" "}
            <span className="text-rose-400">typography art</span>.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
            Convert any photo or 6-second clip 100% locally in your browser into
            dense, recognizable portraits woven from &ldquo;I Love You&rdquo; in
            all {LANGUAGES.length} world languages—then share a private 24-hour
            link.
          </p>
        </div>

        <ForYouStudio />
      </main>

      <footer className="border-t border-white/[0.06] py-6">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Link href="/" aria-label="ForYou" className="inline-flex items-center">
              <Image
                src="/foryou-wordmark.png"
                alt="ForYou"
                width={1246}
                height={356}
                className="h-5 w-auto opacity-80 mix-blend-lighten transition-opacity hover:opacity-100"
              />
            </Link>
            <span aria-hidden="true" className="hidden text-zinc-700 sm:inline">
              •
            </span>
            <span>
              Designed and developed by{" "}
              <a
                href="https://magicprincebgb.tech"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-rose-400 underline-offset-4 transition-colors hover:text-rose-300 hover:underline"
              >
                magicprincebgb
              </a>
            </span>
          </div>

          <FooterStats />

          <span className="font-mono">
            Original media never uploaded • Links expire in 24h
          </span>
        </div>
      </footer>
    </div>
  );
}
