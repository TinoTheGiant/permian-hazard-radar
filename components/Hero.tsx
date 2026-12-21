"use client";

import { useMemo } from "react";
import { cutoffTs, fmtRelative } from "@/lib/geo";
import type { RadarData } from "@/lib/types";

function Stat({ value, label, tone }: { value: string; label: string; tone: string }) {
  return (
    <div className={`hero-stat tone-${tone}`}>
      <b>{value}</b>
      <span>{label}</span>
    </div>
  );
}

export default function Hero({ data, onOpenMap }: { data: RadarData | null; onOpenMap: (e: { preventDefault: () => void }) => void }) {
  const stats = useMemo(() => {
    if (!data) return null;
    const m = data.manifest.layers;
    const yearCut = cutoffTs(365);
    const plumesYear = data.plumes.features.filter((f) => f.properties.ts >= yearCut).length;
    const flareSites = m.flares?.status === "pending" ? null : data.flares.features.filter((f) => f.properties.n30 > 0).length;
    const p95 = m.no2?.p95;
    const p50 = m.no2?.p50;
    const no2Ratio = p95 && p50 ? p95 / p50 : null;
    const hotspots = data.hotspots.features.length;
    return { plumesAll: data.plumes.features.length, plumesYear, flareSites, no2Ratio, hotspots, updated: data.manifest.generated_at };
  }, [data]);

  return (
    <header className="hero" id="top">
      <div className="hero-grid" aria-hidden="true" />
      <div className="hero-inner">
        <p className="kicker">
          <span className="pulse" /> Open satellite data · all of Texas
        </p>
        <h1>
          The invisible side
          <br />
          of Texas industry.
        </h1>
        <p className="hero-lede">
          Methane leaks, gas flares and dirty air don&apos;t show up from the street. Satellites see them every day. This
          radar puts their public data on one map of the whole state, so anyone in Texas can check what&apos;s happening
          near home, and see where the hotspots are, from the Permian Basin to the Eagle Ford and the Houston Ship Channel.
        </p>
        <div className="hero-ctas">
          <a className="btn btn-ink" href="#map" onClick={onOpenMap}>
            Check your area <span aria-hidden="true">→</span>
          </a>
          <a className="btn btn-ghost" href="#how">
            How it works
          </a>
        </div>

        <div className="hero-stats" aria-live="polite">
          <Stat tone="plume" value={stats ? stats.plumesYear.toLocaleString() : "…"} label="methane plumes seen across Texas in the last 12 months" />
          <Stat tone="hot" value={stats ? String(stats.hotspots) : "…"} label="hotspots where detections cluster" />
          <Stat
            tone="flare"
            value={stats ? (stats.flareSites != null ? stats.flareSites.toLocaleString() : "–") : "…"}
            label={stats && stats.flareSites == null ? "flare sites (data coming soon)" : "flare sites burning in the last 30 nights"}
          />
          <Stat
            tone="no2"
            value={stats?.no2Ratio ? `${stats.no2Ratio.toFixed(1)}×` : "…"}
            label="NO₂ at the worst spots vs. the Texas median"
          />
        </div>
        <p className="hero-source">
          Sources: Carbon Mapper · NASA FIRMS · Copernicus Sentinel-5P. Updated {fmtRelative(stats?.updated)}, refreshed daily.
        </p>
      </div>
    </header>
  );
}
