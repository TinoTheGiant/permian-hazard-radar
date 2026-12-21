"use client";

import { useState } from "react";
import { useTheme } from "@/lib/theme";
import type { Manifest } from "@/lib/types";

type YearRow = { year: number; texas: number; permian: number; permian_m4: number };

const W = 640;
const H = 250;
const M = { top: 22, right: 12, bottom: 44, left: 44 };
// Quake cyan, validated against the flare and plume colours in each theme.
const BAR = { light: "#0891b2", dark: "#12a8c2" };

function niceMax(v: number): number {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}

function YearChart({ rows }: { rows: YearRow[] }) {
  const bar = BAR[useTheme()];
  const [hover, setHover] = useState<number | null>(null);
  const n = rows.length;
  const max = niceMax(Math.max(...rows.map((r) => r.permian), 1));
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const step = iw / n;
  const bw = Math.max(8, step - 8);
  const x = (i: number) => M.left + i * step + (step - bw) / 2;
  const y = (v: number) => M.top + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  const h = hover != null ? rows[hover] : null;
  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart"
        role="img"
        aria-label={`Earthquakes of magnitude 2 and up per year inside the Permian Basin box, ${rows[0].year} to ${rows[n - 1].year}. Peak ${Math.max(...rows.map((r) => r.permian))} in a year.`}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="chart-tick">{t.toLocaleString()}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const top = y(r.permian);
          const hgt = M.top + ih - top;
          return (
            <g key={r.year} onPointerEnter={() => setHover(i)}>
              <rect x={M.left + i * step} y={M.top} width={step} height={ih + M.bottom} fill="transparent" />
              {hgt > 0 && (
                <path
                  d={`M${x(i)},${M.top + ih} V${top + Math.min(4, hgt)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${M.top + ih} Z`}
                  fill={bar}
                  opacity={hover == null || hover === i ? 1 : 0.55}
                />
              )}
              <text x={x(i) + bw / 2} y={H - 24} textAnchor="middle" className="chart-tick">{r.year}</text>
              <text x={x(i) + bw / 2} y={H - 8} textAnchor="middle" className="chart-tick qs-m4">{r.permian_m4 ? `${r.permian_m4}×M4+` : "–"}</text>
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="chart-tip" style={{ left: `${Math.min(82, Math.max(18, ((x(hover) + bw / 2) / W) * 100))}%` }} role="status">
          <strong>{h.year}</strong>
          <span>{h.permian.toLocaleString()} quakes in the Permian box</span>
          <span className="muted">{h.permian_m4} of magnitude 4+ · {h.texas.toLocaleString()} statewide</span>
        </div>
      )}
    </div>
  );
}

export default function QuakeStory({ manifest }: { manifest: Manifest | null }) {
  const meta = manifest?.layers.quakes as (Manifest["layers"]["plumes"] & { by_year?: YearRow[] }) | undefined;
  const rows = meta?.by_year?.filter((r) => r.year < new Date().getFullYear() + 1) ?? [];
  const total = meta?.count;
  return (
    <section className="qs" id="quakes" aria-labelledby="qs-title">
      <div className="section-inner">
        <p className="kicker">Why earthquakes?</p>
        <h2 id="qs-title">The hazard that goes underground</h2>
        <div className="qs-grid">
          <div className="qs-copy">
            <p className="qs-lede">
              This site maps what oil and gas production releases but people can&apos;t see. Methane and flare smoke go
              into the air. A third byproduct goes underground: the salty water that comes up with the oil.
            </p>
            <p>
              Permian wells bring up several barrels of this &ldquo;produced water&rdquo; for every barrel of oil. Most of it
              is pumped back down disposal wells. At high enough volumes, that pressure can reach old faults and let them
              slip. Texas scientists and the Railroad Commission link many of West Texas&apos;s quakes to this disposal, so
              quakes are the underground side of the same activity as the plumes and flares on the map.
            </p>
            <p>
              Before about 2020, quakes people could feel were rare here. Since 2021 the basin has had hundreds a year, including
              a magnitude 5.4 in Reeves County, near Pecos, in November 2022, one of the strongest in Texas in decades. In response the Railroad Commission
              set up seismic response areas around Midland, Odessa and Pecos that limit how much can be injected.
            </p>
            <ul className="qs-points">
              <li>
                <b>For people who live here:</b> stronger quakes crack walls and foundations, and wells and pipelines run
                through the same ground.
              </li>
              <li>
                <b>On this map:</b> turn on <em>Earthquakes</em> and <em>Disposal wells</em> together to see where they
                overlap. Tap a quake to see how many disposal wells are within 10 km.
              </li>
              <li>
                <b>What the map can&apos;t say:</b> which well, if any, caused a given quake. Deep disposal matters more
                than shallow, volumes change month to month, and disposal wells are everywhere in the basin.{" "}
                <a href="methods#limits">Read the limits</a>.
              </li>
            </ul>
          </div>
          <article className="trend-card qs-card">
            <h3>Quakes per year in the Permian Basin box</h3>
            <p className="trend-sub">
              Magnitude 2 and up, from the USGS catalogue including TexNet{total ? ` (${total.toLocaleString()} across Texas since 2017)` : ""}. Below each year: how many were magnitude 4 or more.
            </p>
            {rows.length ? <YearChart rows={rows} /> : <p className="trend-empty">The yearly counts appear after the next data refresh.</p>}
            <p className="trend-note">
              TexNet added many stations from 2017 to 2020, so early years undercount small quakes. The magnitude 4+
              row is the fairer comparison over time. {rows.length > 0 && rows[rows.length - 1].year === new Date().getFullYear() ? `${rows[rows.length - 1].year} is the year so far.` : null}
            </p>
            {rows.length > 0 && (
              <details className="trend-table">
                <summary>View as table</summary>
                <table>
                  <thead>
                    <tr><th>Year</th><th>Permian</th><th>Permian M4+</th><th>Texas</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.year}><td>{r.year}</td><td>{r.permian.toLocaleString()}</td><td>{r.permian_m4}</td><td>{r.texas.toLocaleString()}</td></tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
            <p className="qs-sources">
              Sources:{" "}
              <a href="https://rrc.texas.gov/oil-and-gas/applications-and-permits/injection-storage-permits/oil-and-gas-waste-disposal/injection-disposal-permit-procedures/seismicity-review/seismicity-response" target="_blank" rel="noreferrer">Railroad Commission seismicity response</a>
              {" · "}
              <a href="https://www.jsg.utexas.edu/news/2022/11/texnet-records-m5-3-and-m4-1-seismic-events-in-reeves-county-texas/" target="_blank" rel="noreferrer">TexNet on the 2022 Reeves County quake</a>
              {" · "}
              <a href="https://earthquake.usgs.gov/earthquakes/search/" target="_blank" rel="noreferrer">USGS catalogue</a>
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
