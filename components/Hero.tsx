"use client";

import { useMemo } from "react";
import { inBasin, cutoffTs, fmtRelative } from "@/lib/geo";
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
    // The headline numbers stay about the Permian focus box; the map shows all of Texas.
    const here = <T extends { geometry: { coordinates: number[] } }>(f: T) => inBasin(f.geometry.coordinates[0], f.geometry.coordinates[1]);
    const basinPlumes = data.plumes.features.filter(here);
    const plumesYear = basinPlumes.filter((f) => f.properties.ts >= yearCut).length;
    const flareSites = m.flares?.status === "pending" ? null : data.flares.features.filter((f) => here(f) && f.properties.n30 > 0).length;
    const p95 = m.no2?.basin_p95 ?? m.no2?.p95;
    const p50 = m.no2?.basin_p50 ?? m.no2?.p50;
    const no2Ratio = p95 && p50 ? p95 / p50 : null;
    return { plumesAll: basinPlumes.length, plumesYear, flareSites, no2Ratio, updated: data.manifest.generated_at };
  }, [data]);

  return (
    <header className="hero" id="top">
      <div className="hero-grid" aria-hidden="true" />
      <div className="hero-inner">
        <p className="kicker">
          <span className="pulse" /> Open satellite data · Midland–Odessa, Texas
        </p>
        <h1>
          The invisible side
          <br />
          of the oil patch.
        </h1>
        <p className="hero-lede">
          Methane leaks, gas flares and dirty air don&apos;t show up from the street. Satellites see them every day. This
          radar puts their public data on one map, so anyone in the Permian Basin can check what&apos;s happening near
          home. It focuses on the core of the basin around Midland and Odessa, and you can zoom out to see the same layers for all of Texas.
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
          <Stat tone="plume" value={stats ? stats.plumesAll.toLocaleString() : "…"} label="methane plumes detected over the basin since 2019" />
          <Stat tone="plume" value={stats ? stats.plumesYear.toLocaleString() : "…"} label="basin plumes in the last 12 months" />
          <Stat
            tone="flare"
            value={stats ? (stats.flareSites != null ? stats.flareSites.toLocaleString() : "–") : "…"}
            label={stats && stats.flareSites == null ? "flare sites (data coming soon)" : "basin flare sites burning in the last 30 nights"}
          />
          <Stat
            tone="no2"
            value={stats?.no2Ratio ? `${stats.no2Ratio.toFixed(1)}×` : "…"}
            label="NO₂ at the worst spots vs. the basin median"
          />
        </div>
        <p className="hero-source">
          Sources: Carbon Mapper · NASA FIRMS · Copernicus Sentinel-5P. Updated {fmtRelative(stats?.updated)}, refreshed daily.
        </p>
      </div>
    </header>
  );
}
