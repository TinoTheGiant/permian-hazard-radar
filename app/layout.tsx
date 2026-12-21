import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter_Tight } from "next/font/google";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { THEME_COLOR, THEME_SCRIPT } from "@/lib/theme";

const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

const SITE = "https://permian-hazard-radar.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Texas Hazard Radar · methane, flares and NO₂ from space",
  description:
    "Methane leaks, gas flares and nitrogen dioxide across Texas, mapped from public satellite data and refreshed daily, with the hotspots highlighted.",
  openGraph: {
    title: "Texas Hazard Radar",
    description: "The invisible side of the oil patch, mapped from public satellite data.",
    type: "website",
    url: SITE,
    siteName: "Texas Hazard Radar",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Texas Hazard Radar: methane plumes, gas flares and NO₂ over Texas" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Texas Hazard Radar",
    description: "The invisible side of the oil patch, mapped from public satellite data.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${interTight.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Sets light/dark before first paint, so the page never flashes the wrong theme. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
