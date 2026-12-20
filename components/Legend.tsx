"use client";

import type { LayerKey, RadarData } from "@/lib/types";

export default function Legend({ data, visible }: { data: RadarData | null; visible: Record<LayerKey, boolean> }) {
  if (!data) return null;
  const rows: { key: "no2" | "ch4"; cls: string }[] = [
    { key: "no2", cls: "grad-no2" },
    { key: "ch4", cls: "grad-ch4" },
  ];
  const shown = rows.filter((r) => visible[r.key] && data.manifest.layers[r.key]?.status !== "pending");
  return (
    <div className="legend" aria-label="Legend">
      <div className="legend-row">
        <span className="dot dot-flare" /> Flare site <span className="muted">(brighter = more nights)</span>
      </div>
      <div className="legend-row">
        <span className="dot dot-plume" /> Methane plume <span className="muted">(bigger = higher rate)</span>
      </div>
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
