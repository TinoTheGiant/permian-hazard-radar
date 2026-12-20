import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Permian Hazard Radar · Midland–Odessa",
  description:
    "Methane leaks, gas flares and nitrogen dioxide over Midland–Odessa, mapped from public satellite data and refreshed daily.",
  openGraph: {
    title: "Permian Hazard Radar",
    description: "The invisible side of the oil patch, mapped from public satellite data.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a0e13",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
