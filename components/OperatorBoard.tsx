"use client";

import { useMemo, useState } from "react";
import { cutoffTs, inBasin } from "@/lib/geo";
import type { OperatorMatch, RadarData } from "@/lib/types";

const KEEP_UPPER = new Set(["LLC", "LP", "LTD", "USA", "II", "III", "LLP", "TX", "NM", "XTO", "EOG", "BPX", "COG", "SM"]);
function prettyName(raw: string): string {
  return raw
    .split(/\s+/)
    .map((w) => {
      const bare = w.replace(/[.,]/g, "");
      if (KEEP_UPPER.has(bare) || /[\d&]/.test(w) || bare.length <= 2) return w;
      return w.charAt(0) + w.slice(1).toLowerCase();
    })
    .join(" ");
}

function opsOf(v: OperatorMatch[] | string | undefined): OperatorMatch[] {
  if (!v) return [];
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as OperatorMatch[];
    } catch {
      return [];
    }
  }
  return v;
}

interface Row {
  name: string;
  plumes: number;
  flares: number;
  closest: number;
}


export default function OperatorBoard({ data }: { data: RadarData | null }) {
  const [region, setRegion] = useState<"texas" | "permian">("texas");
  const [showAll, setShowAll] = useState(false);

  const rows = useMemo(() => {
    if (!data) return [];
    const by = new Map<string, Row>();
    const add = (ops: OperatorMatch[], kind: "plumes" | "flares") => {
      ops.forEach(([name], i) => {
        const r = by.get(name) ?? { name, plumes: 0, flares: 0, closest: 0 };
        r[kind] += 1;
        // ops are sorted nearest first by the pipeline
        if (i === 0) r.closest += 1;
        by.set(name, r);
      });
    };
    const since = cutoffTs(365);
    for (const f of data.plumes.features) {
      if (f.properties.ts < since) continue;
      if (region === "permian" && !inBasin(f.geometry.coordinates[0], f.geometry.coordinates[1])) continue;
      add(opsOf(f.properties.ops), "plumes");
    }
    for (const f of data.flares.features) {
      if (!(f.properties.n30 > 0)) continue;
      if (region === "permian" && !inBasin(f.geometry.coordinates[0], f.geometry.coordinates[1])) continue;
      add(opsOf(f.properties.ops), "flares");
    }
    return [...by.values()].sort((a, b) => b.plumes + b.flares - (a.plumes + a.flares) || b.closest - a.closest);
  }, [data, region]);

  const shown = rows.slice(0, showAll ? 25 : 10);
  const max = Math.max(1, ...shown.map((r) => r.plumes + r.flares));

  return (
    <section className="ops-board" id="operators" aria-labelledby="ops-title">
      <div className="section-inner">
        <p className="kicker">Operators nearby</p>
        <h2 id="ops-title">Whose wells sit closest to the detections</h2>
        <p className="ops-lede">
          For every plume seen in the last 12 months and every flare site active in the last 30 nights, the map lists the
          operators of active wells within 500 m (plumes) or 750 m (flares). This table adds those up. It shows who works
          near the detections, <b>not who caused them</b>: pipelines and plants aren&apos;t in the well data, one detection can
          sit near several operators, and operators with more wells will appear near more detections.{" "}
          <a href="/methods#near">Why near ≠ caused by</a>
        </p>

        <div className="ops-controls">
          <div className="segmented" role="radiogroup" aria-label="Area">
            {(["texas", "permian"] as const).map((r) => (
              <button key={r} role="radio" aria-checked={region === r} className={region === r ? "on" : ""} onClick={() => setRegion(r)}>
                {r === "texas" ? "All of Texas" : "Permian Basin"}
              </button>
            ))}
          </div>
          <ul className="chart-legend" aria-hidden="true">
            <li><i style={{ background: "var(--plume)" }} /> Plumes nearby</li>
            <li><i style={{ background: "var(--flare)" }} /> Flare sites nearby</li>
          </ul>
        </div>

        {shown.length === 0 ? (
          <p className="trend-empty">{data ? "No matched detections in this area." : "Loading…"}</p>
        ) : (
          <div className="ops-table-wrap">
            <table className="ops-table">
              <caption className="sr-only">Operators with active wells near the most recent detections</caption>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Operator</th>
                  <th scope="col" className="num">Plumes<span className="wide"> nearby</span></th>
                  <th scope="col" className="num"><span className="wide">Flare sites nearby</span><span className="narrow">Flares</span></th>
                  <th scope="col" className="num" title="Detections where this operator's well was the nearest one">Nearest<span className="wide"> well</span></th>
                  <th scope="col" className="bar-col"><span className="sr-only">Share</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <tr key={r.name}>
                    <td className="rank">{i + 1}</td>
                    <th scope="row">{prettyName(r.name)}</th>
                    <td className="num">{r.plumes}</td>
                    <td className="num">{r.flares}</td>
                    <td className="num">{r.closest}</td>
                    <td className="bar-col" aria-hidden="true">
                      <span className="ops-bar">
                        {r.plumes > 0 && <span style={{ width: `${(r.plumes / max) * 100}%`, background: "var(--plume)" }} />}
                        {r.flares > 0 && <span style={{ width: `${(r.flares / max) * 100}%`, background: "var(--flare)" }} />}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 10 && (
          <button className="link ops-more" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show top 10" : `Show top 25 of ${rows.length} operators`}
          </button>
        )}
        <p className="ops-fine">
          Operators from the Texas Railroad Commission&apos;s latest monthly well records and New Mexico&apos;s Oil
          Conservation Division. Records can trail a sale of wells by weeks.
        </p>
      </div>
    </section>
  );
}
