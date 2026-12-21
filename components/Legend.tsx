"use client";

import { useEffect, useState } from "react";
import type { LayerKey, RadarData } from "@/lib/types";

export default function Legend({ data, visible, isMobile }: { data: RadarData | null; visible: Record<LayerKey, boolean>; isMobile: boolean }) {
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(!isMobile), [isMobile]);
  if (!data) return null;
  if (!open) {
    return (
      <button className="legend-toggle" onClick={() => setOpen(true)} aria-expanded="false">
        <span className="dot dot-flare" /><span className="dot dot-plume" /> Legend
      </button>
    );
  }
  const rows: { key: "no2" | "ch4"; cls: string }[] = [
    { key: "no2", cls: "grad-no2" },
    { key: "ch4", cls: "grad-ch4" },
  ];
  const shown = rows.filter((r) => visible[r.key] && data.manifest.layers[r.key]?.status !== "pending");
  return (
    <div className="legend" aria-label="Legend">
      {isMobile && (
        <button className="legend-close" onClick={() => setOpen(false)} aria-label="Hide legend">×</button>
      )}
      <div className="legend-row">
        <span className="dot dot-flare" /> Flare site <span className="muted">(brighter = more nights)</span>
      </div>
      <div className="legend-row">
        <span className="dot dot-plume" /> Methane plume <span className="muted">(bigger = higher rate)</span>
      </div>
      {data.hotspots.features.length > 0 && (
        <div className="legend-row">
          <span className="sq sq-hot" /> Hotspot <span className="muted">(densest detections)</span>
        </div>
      )}
      {visible.quakes && data.manifest.layers.quakes?.status !== undefined && data.manifest.layers.quakes.status !== "pending" && (
        <div className="legend-row">
          <span className="dot dot-quake" /> Earthquake <span className="muted">(bigger = stronger)</span>
        </div>
      )}
      {visible.disposal && data.manifest.layers.disposal?.status !== undefined && data.manifest.layers.disposal.status !== "pending" && (
        <div className="legend-row">
          <span className="dot dot-disposal" /> Disposal or injection well
        </div>
      )}
      {shown.map(({ key, cls }) => {
        const m = data.manifest.layers[key];
        return (
          <div className="legend-grad" key={key}>
            <div className="legend-label">{m.label} <span className="muted">{m.unit}</span></div>
            <div className={`grad ${cls}`} />
            <div className="grad-ticks">
              <span>{m.p5 ?? "low"}</span>
              <span>{m.p50 != null ? `median ${m.p50}` : ""}</span>
              <span>{m.p95 ?? "high"}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
