import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Outfit } from "next/font/google";
import StoreSync from "@/components/StoreSync";
import Toaster from "@/components/Toaster";
import { BRAND, SITE_URL } from "@/lib/config";
import "./globals.css";

// Outfit is the typeface of the official DressSync wordmark, so UI text and logo match.
const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], display: "swap" });
const display = Instrument_Serif({ variable: "--font-serif-display", subsets: ["latin"], weight: "400", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${BRAND.name} | AI-powered fashion & accessories`,
    template: `%s | ${BRAND.name}`,
  },
  description:
    "Discover clothing and accessories that fit your style, occasion and budget. DressSync pairs a curated marketplace with an AI stylist that understands what you are looking for.",
  applicationName: BRAND.name,
  keywords: ["DressSync", "fashion marketplace", "AI stylist", "clothing", "accessories", "online fashion India"],
  openGraph: {
    type: "website",
    siteName: BRAND.name,
    title: `${BRAND.name} | AI-powered fashion & accessories`,
    description: "A curated fashion marketplace with an AI stylist that helps you find what suits you.",
    images: [{ url: "/brand/dresssync-primary-light.svg", width: 660, height: 200, alt: BRAND.name }],
  },
  twitter: { card: "summary", title: BRAND.name, description: BRAND.tagline },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0f1020",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${display.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
        >
          Skip to content
        </a>
        <StoreSync />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
