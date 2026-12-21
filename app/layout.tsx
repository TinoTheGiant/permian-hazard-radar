import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter_Tight } from "next/font/google";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

const SITE = "https://permian-hazard-radar.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Permian Hazard Radar · Midland–Odessa",
  description:
    "Methane leaks, gas flares and nitrogen dioxide over Midland–Odessa, mapped from public satellite data and refreshed daily.",
  openGraph: {
    title: "Permian Hazard Radar",
    description: "The invisible side of the oil patch, mapped from public satellite data.",
    type: "website",
    url: SITE,
    siteName: "Permian Hazard Radar",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Permian Hazard Radar: methane plumes, gas flares and NO₂ over Texas" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Permian Hazard Radar",
    description: "The invisible side of the oil patch, mapped from public satellite data.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#f4f2ee",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${interTight.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
