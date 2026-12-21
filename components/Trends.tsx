"use client";

import { useMemo, useState } from "react";
import { useTheme } from "@/lib/theme";

export interface TrendsData {
  generated: string;
  flares_nightly: { date: string; texas: number; permian: number }[];
  plumes_quarterly: { quarter: string; satellite: number; aircraft: number; permian: number; median_kg_h: number | null }[];
}

// Colours validated with the dataviz palette checker on each theme's panel surface
// (light #fbfaf7, dark #1a1917). Dark mode is its own palette, not a flip.
const C_LIGHT = {
  texas: "#e5480b",
  permian: "#9a3412",
  satellite: "#7c3aed",
  aircraft: "#a78bfa", // below 3:1 on the surface: always shown with a legend and a table view
  grid: "#e2ddd4",
  axis: "#5e5a53",
  surface: "#fbfaf7",
  hover: "rgba(17,17,17,0.05)",
};
const C_DARK: typeof C_LIGHT = {
  texas: "#f2622a",
  permian: "#3b9be8",
  satellite: "#9b7ff2",
  aircraft: "#5e48bd", // below 3:1 on the surface: always shown with a legend and a table view
  grid: "#2e2b27",
  axis: "#a8a297",
  surface: "#1a1917",
  hover: "rgba(255,255,255,0.06)",
};
const usePalette = () => (useTheme() === "dark" ? C_DARK : C_LIGHT);

const W = 640;
const H = 260;
const M = { top: 16, right: 92, bottom: 30, left: 40 };

function niceMax(v: number): number {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

const fmtDay = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function FlareChart({ rows }: { rows: TrendsData["flares_nightly"] }) {
  const C = usePalette();
  const [hover, setHover] = useState<number | null>(null);
  const n = rows.length;
  const max = niceMax(Math.max(...rows.map((r) => r.texas), 1));
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const x = (i: number) => M.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => M.top + ih - (v / max) * ih;
  const line = (k: "texas" | "permian") => rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r[k]).toFixed(1)}`).join("");
  const ticks = [0, max / 2, max];
  const xTicks = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
  const last = rows[n - 1];
  // Keep the two end labels apart.
  let ly1 = y(last.texas), ly2 = y(last.permian);
  if (Math.abs(ly1 - ly2) < 16) ly2 = ly1 + 16;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - M.left) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const h = hover !== null ? rows[hover] : null;

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`Flare sites burning each night, ${fmtDay(rows[0].date)} to ${fmtDay(last.date)}. Latest: ${last.texas} across Texas, ${last.permian} in the Permian Basin.`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke={C.grid} strokeWidth={1} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">{t}</text>
          </g>
        ))}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} className="chart-tick">{fmtDay(rows[i].date)}</text>
        ))}
        <path d={line("texas")} fill="none" stroke={C.texas} strokeWidth={2} strokeLinejoin="round" />
        <path d={line("permian")} fill="none" stroke={C.permian} strokeWidth={2} strokeLinejoin="round" />
        {n < 20 && rows.map((r, i) => (
          <g key={r.date}>
            <circle cx={x(i)} cy={y(r.texas)} r={4} fill={C.texas} stroke={C.surface} strokeWidth={2} />
            <circle cx={x(i)} cy={y(r.permian)} r={4} fill={C.permian} stroke={C.surface} strokeWidth={2} />
          </g>
        ))}
        <text x={x(n - 1) + 8} y={ly1} dy="0.32em" className="chart-label">Texas {last.texas}</text>
        <text x={x(n - 1) + 8} y={ly2} dy="0.32em" className="chart-label">Permian {last.permian}</text>
        {h && hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} stroke={C.axis} strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(h.texas)} r={5} fill={C.texas} stroke={C.surface} strokeWidth={2} />
            <circle cx={x(hover)} cy={y(h.permian)} r={5} fill={C.permian} stroke={C.surface} strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && hover !== null && (
        <div className="chart-tip" style={{ left: `${Math.min(84, Math.max(16, (x(hover) / W) * 100))}%` }} role="status">
          <b>{fmtDay(h.date)}</b>
          <span><i style={{ background: C.texas }} /> Texas {h.texas}</span>
          <span><i style={{ background: C.permian }} /> Permian {h.permian}</span>
        </div>
      )}
    </div>
  );
}

function PlumeChart({ rows }: { rows: TrendsData["plumes_quarterly"] }) {
  const C = usePalette();
  const [hover, setHover] = useState<number | null>(null);
  const n = rows.length;
  const max = niceMax(Math.max(...rows.map((r) => r.satellite + r.aircraft), 1));
  const iw = W - M.left - 16;
  const ih = H - M.top - M.bottom;
  const band = iw / n;
  const bw = Math.max(3, Math.min(18, band - 3));
  const x = (i: number) => M.left + i * band + (band - bw) / 2;
  const y = (v: number) => M.top + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  const top = (x0: number, y0: number, w: number, h: number) => {
    const r = Math.min(4, w / 2, h);
    return `M${x0},${y0 + h}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + h}Z`;
  };
  const h = hover !== null ? rows[hover] : null;

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`Methane plume detections per quarter from ${rows[0].quarter} to ${rows[n - 1].quarter}, split by satellite and aircraft.`} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - 16} y1={y(t)} y2={y(t)} stroke={C.grid} strokeWidth={1} />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">{t.toLocaleString()}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const sat = r.satellite, air = r.aircraft;
          const ySat = y(sat), yAll = y(sat + air);
          const gap = sat > 0 && air > 0 ? 2 : 0;
          return (
            <g key={r.quarter} onPointerEnter={() => setHover(i)}>
              <rect x={M.left + i * band} y={M.top} width={band} height={ih} fill="transparent" />
              {sat > 0 && (air > 0 ? <rect x={x(i)} y={ySat} width={bw} height={M.top + ih - ySat} fill={C.satellite} /> : <path d={top(x(i), ySat, bw, M.top + ih - ySat)} fill={C.satellite} />)}
              {air > 0 && <path d={top(x(i), yAll, bw, Math.max(0, ySat - yAll - gap))} fill={C.aircraft} />}
              {r.quarter.endsWith("Q1") && <text x={x(i)} y={H - 8} className="chart-tick">{r.quarter.slice(0, 4)}</text>}
            </g>
          );
        })}
        {h && hover !== null && <rect x={M.left + hover * band} y={M.top} width={band} height={ih} fill={C.hover} pointerEvents="none" />}
      </svg>
      {h && hover !== null && (
        <div className="chart-tip" style={{ left: `${Math.min(80, Math.max(20, ((x(hover) + bw / 2) / W) * 100))}%` }} role="status">
          <b>{h.quarter.replace("-", " ")}{hover === n - 1 ? " (so far)" : ""}</b>
          <span><i style={{ background: C.satellite }} /> Satellite {h.satellite}</span>
          <span><i style={{ background: C.aircraft }} /> Aircraft {h.aircraft}</span>
          <span className="muted">{h.permian} in the Permian{h.median_kg_h ? ` · median ${h.median_kg_h.toLocaleString()} kg/h` : ""}</span>
        </div>
      )}
    </div>
  );
}

export default function Trends({ data }: { data: TrendsData | null }) {
  const C = usePalette();
  const nights = data?.flares_nightly ?? [];
  const quarters = data?.plumes_quarterly ?? [];
  const recent = useMemo(() => {
    const last4 = quarters.slice(-4);
    return last4.reduce((s, q) => s + q.satellite, 0);
  }, [quarters]);

  return (
    <section className="trends" id="trends" aria-labelledby="trends-title">
      <div className="section-inner">
        <p className="kicker">Trends</p>
        <h2 id="trends-title">How activity changes over time</h2>
        <div className="trend-grid">
          <article className="trend-card">
            <h3>Flare sites burning each night</h3>
            <p className="trend-sub">Distinct flare sites seen by VIIRS each night, across Texas and inside the Permian Basin box.</p>
            {nights.length ? <FlareChart rows={nights} /> : <p className="trend-empty">Waiting for the first nightly data.</p>}
            <ul className="chart-legend" aria-hidden="true">
              <li><i style={{ background: C.texas }} /> All of Texas</li>
              <li><i style={{ background: C.permian }} /> Permian Basin</li>
            </ul>
            {nights.length > 0 && nights.length < 30 && (
              <p className="trend-note">History is still building: {nights.length} night{nights.length === 1 ? "" : "s"} so far. The daily refresh fills in the last 90 days and then keeps adding a night each day.</p>
            )}
            <details className="trend-table">
              <summary>View as table</summary>
              <table>
                <thead><tr><th scope="col">Night</th><th scope="col">Texas</th><th scope="col">Permian</th></tr></thead>
                <tbody>{[...nights].reverse().map((r) => <tr key={r.date}><td>{fmtDay(r.date)}</td><td>{r.texas}</td><td>{r.permian}</td></tr>)}</tbody>
              </table>
            </details>
          </article>

          <article className="trend-card">
            <h3>Methane plumes detected per quarter</h3>
            <p className="trend-sub">{recent.toLocaleString()} satellite detections in the last four quarters. Bars rise and fall mostly with when instruments flew, so read this as observation history, not an emissions trend.</p>
            {quarters.length ? <PlumeChart rows={quarters} /> : <p className="trend-empty">No plume data yet.</p>}
            <ul className="chart-legend" aria-hidden="true">
              <li><i style={{ background: C.satellite }} /> Satellite (Tanager-1, EMIT)</li>
              <li><i style={{ background: C.aircraft }} /> Aircraft campaigns</li>
            </ul>
            <details className="trend-table">
              <summary>View as table</summary>
              <table>
                <thead><tr><th scope="col">Quarter</th><th scope="col">Satellite</th><th scope="col">Aircraft</th><th scope="col">Permian</th><th scope="col">Median kg/h</th></tr></thead>
                <tbody>{[...quarters].reverse().map((r) => <tr key={r.quarter}><td>{r.quarter.replace("-", " ")}</td><td>{r.satellite}</td><td>{r.aircraft}</td><td>{r.permian}</td><td>{r.median_kg_h?.toLocaleString() ?? "–"}</td></tr>)}</tbody>
              </table>
            </details>
          </article>
        </div>
      </div>
    </section>
  );
}
