import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  "https://foryou.magicprincebgb.tech";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "ForYou — Say I Love You in Every Language",
    template: "%s | ForYou",
  },
  description:
    "Create and share expressive dark-mode typography art using curated 'I Love You' phrases across 40 world languages, custom phrases, or multi-language mixes.",
  applicationName: "ForYou",
  keywords: [
    "ForYou",
    "I Love You",
    "multilingual love messages",
    "typography art",
    "shareable love note",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "ForYou",
    title: "ForYou — Say I Love You in Every Language",
    description:
      "Craft personalized love messages with curated transliterated phrases from 40 languages, custom text, or multi-language mixes.",
    locale: "en_US",
    images: [
      {
        url: "/og-logo.png",
        width: 1200,
        height: 630,
        alt: "ForYou — Say I Love You in Every Language",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ForYou — Say I Love You in Every Language",
    description:
      "Craft personalized love messages with curated transliterated phrases from 40 languages, custom text, or multi-language mixes.",
    images: ["/og-logo.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: "#07070a",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans selection:bg-rose-500/30 selection:text-rose-100">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
          <div className="absolute -top-48 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-rose-500/[0.07] blur-[120px]" />
          <div className="absolute bottom-0 right-0 h-[320px] w-[420px] rounded-full bg-fuchsia-500/[0.05] blur-[120px]" />
        </div>
        {children}
      </body>
    </html>
  );
}
