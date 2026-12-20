"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AddressSearch from "./AddressSearch";
import { cutoffTs, fmtKm, fmtRelative, plumeRangeLabel, summarizeNearby } from "@/lib/geo";
import type { FlareProps, LayerKey, Place, PlumeRange, RadarData, Window } from "@/lib/types";

const LAYERS: { key: LayerKey; title: string; blurb: string; swatch: string; file: string }[] = [
  { key: "plumes", title: "Methane plumes", blurb: "Leaks seen from orbit and aircraft", swatch: "swatch-plume", file: "plumes" },
  { key: "flares", title: "Gas flares", blurb: "Night-time heat sources", swatch: "swatch-flare", file: "flares" },
  { key: "no2", title: "Nitrogen dioxide", blurb: "30-day average, ~2.5 km grid", swatch: "swatch-no2", file: "no2" },
  { key: "ch4", title: "Regional methane", blurb: "60-day average, ~5 km grid", swatch: "swatch-ch4", file: "ch4" },
];

interface Props {
  data: RadarData | null;
  loadError: string | null;
  visible: Record<LayerKey, boolean>;
  setVisible: (v: Record<LayerKey, boolean>) => void;
  window: Window;
  setWindow: (w: Window) => void;
  plumeRange: PlumeRange;
  setPlumeRange: (r: PlumeRange) => void;
  place: Place | null;
  setPlace: (p: Place | null) => void;
  onFocus: (lon: number, lat: number) => void;
  onMethods: () => void;
  radiusKm: number;
  isMobile: boolean;
}

export default function Panel(props: Props) {
  const { data, visible, setVisible, window, setWindow, plumeRange, setPlumeRange, place, setPlace, onFocus, onMethods, radiusKm } = props;
  const rangeText = plumeRangeLabel(plumeRange);
  const { isMobile } = props;
  const [collapsed, setCollapsed] = useState(false);
  const touchY = useRef<number | null>(null);

  // On phones the map comes first: start as a peek and drop back to it after a search.
  useEffect(() => setCollapsed(isMobile), [isMobile]);
  const choosePlace = (p: Place | null) => {
    setPlace(p);
    if (isMobile && p) {
      setCollapsed(true);
      (document.activeElement as HTMLElement | null)?.blur();
    }
  };
  const focusPlume = (lon: number, lat: number) => {
    onFocus(lon, lat);
    if (isMobile) setCollapsed(true);
  };

  const counts = useMemo(() => {
    if (!data) return null;
    const cutoff = cutoffTs(plumeRange);
    const plumes = data.plumes.features.filter((f) => f.properties.ts >= cutoff);
    const nKey = `n${window}` as keyof FlareProps;
    const flares = data.flares.features.filter((f) => (f.properties[nKey] as number) > 0);
    const totalKgH = plumes.reduce((s, f) => s + (f.properties.emission ?? 0), 0);
    const biggest = [...plumes].sort((a, b) => (b.properties.emission ?? 0) - (a.properties.emission ?? 0)).slice(0, 5);
    return {
      plumes: plumes.length,
      flares: flares.length,
      totalKgH,
      biggest,
      no2: data.no2.features.length,
      ch4: data.ch4.features.length,
    };
  }, [data, window, plumeRange]);

  const nearby = useMemo(
    () => (data && place ? summarizeNearby(data, place.lon, place.lat, window, plumeRange, radiusKm) : null),
    [data, place, window, plumeRange, radiusKm],
  );

  const layerStat = (key: LayerKey): string => {
    const meta = data?.manifest.layers[key];
    if (!meta || meta.status === "pending") return "Awaiting first data run";
    if (!counts) return "";
    if (key === "plumes") return `${counts.plumes.toLocaleString()} in ${rangeText}`;
    if (key === "flares") return `${counts.flares} sites active in ${window} days`;
    if (key === "no2" || key === "ch4") {
      return meta.period_start ? `${meta.period_start} → ${meta.period_end}` : "";
    }
    return "";
  };

  const flaresLoaded = data?.manifest.layers.flares?.status !== "pending";
  const allPending = data && Object.values(data.manifest.layers).every((l) => l.status === "pending");

  return (
    <aside className={`panel ${collapsed ? "collapsed" : ""}`} aria-label="Map controls">
      <button
        className="panel-handle peek"
        onClick={() => setCollapsed(!collapsed)}
        onTouchStart={(e) => (touchY.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          if (touchY.current == null) return;
          const dy = e.changedTouches[0].clientY - touchY.current;
          touchY.current = null;
          if (dy < -25) setCollapsed(false);
          else if (dy > 25) setCollapsed(true);
        }}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Show layers and filters" : "Hide layers and filters"}
      >
        <span />
      </button>
      <header className="peek">
        <p className="kicker"><span className="pulse" /> Permian Hazard Radar</p>
        <h1>The invisible side of the oil patch</h1>
        <p className="lede">
          Methane leaks, gas flares and polluted air over Midland–Odessa, mapped from public satellite data.
        </p>
      </header>

      <div className="peek">
        <AddressSearch onSelect={choosePlace} onFocus={() => isMobile && setCollapsed(false)} />
      </div>

      {nearby && place && (
        <section className="nearby peek" aria-live="polite">
          <h2>Within {radiusKm} km of {place.name}</h2>
          <div className="stats">
            <div className="stat">
              <b className="c-flare">{flaresLoaded ? nearby.flareSites : "–"}</b>
              <span>{flaresLoaded ? `flare sites active in ${window} days` : "flare data not loaded yet"}</span>
            </div>
            <div className="stat">
              <b className="c-plume">{nearby.plumes}</b>
              <span>methane plumes in {rangeText}</span>
            </div>
          </div>
          <ul className="facts">
            {nearby.nearestFlareKm != null && <li>Nearest active flare: <b>{fmtKm(nearby.nearestFlareKm)}</b></li>}
            {nearby.nearestPlume && (
              <li>
                Nearest plume ever detected: <b>{fmtKm(nearby.nearestPlume.km)}</b>
                {nearby.nearestPlume.props.emission != null && <> ({nearby.nearestPlume.props.emission.toLocaleString()} kg/h, {nearby.nearestPlume.props.date})</>}
              </li>
            )}
            {nearby.no2 != null && nearby.no2Median != null && (
              <li>
                NO₂ here is <b>{Math.round((nearby.no2 / nearby.no2Median) * 100)}%</b> of the basin median
              </li>
            )}
          </ul>
          <p className="source-line">
            <b>Sources:</b> Carbon Mapper (plumes), NASA FIRMS VIIRS (flares), Copernicus Sentinel-5P TROPOMI (NO₂). A
            detection is not a finding about any operator.
          </p>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>Time window</h2>
        </div>
        <div className="range-row">
          <span className="range-label">Flares</span>
          <div className="segmented" role="radiogroup" aria-label="Flare time window">
            {([7, 30, 90] as Window[]).map((w) => (
              <button key={w} role="radio" aria-checked={window === w} className={window === w ? "on" : ""} onClick={() => setWindow(w)}>
                {w} days
              </button>
            ))}
          </div>
        </div>
        <div className="range-row">
          <span className="range-label">Plumes</span>
          <div className="segmented" role="radiogroup" aria-label="Plume time range">
            {([[90, "90 days"], [365, "1 year"], [0, "All"]] as [PlumeRange, string][]).map(([r, label]) => (
              <button key={r} role="radio" aria-checked={plumeRange === r} className={plumeRange === r ? "on" : ""} onClick={() => setPlumeRange(r)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Layers</h2>
        </div>
        {allPending && (
          <p className="notice">
            The data pipeline hasn&apos;t run yet, so the map is empty. Layers fill in after the first daily refresh.
          </p>
        )}
        {props.loadError && <p className="notice notice-error">{props.loadError}</p>}
        <ul className="layers">
          {LAYERS.map((l) => {
            const meta = data?.manifest.layers[l.key];
            return (
              <li key={l.key}>
                <label className={`layer ${visible[l.key] ? "on" : ""}`}>
                  <input
                    type="checkbox"
                    checked={visible[l.key]}
                    onChange={(e) => setVisible({ ...visible, [l.key]: e.target.checked })}
                  />
                  <span className={`swatch ${l.swatch}`} />
                  <span className="layer-text">
                    <span className="layer-title">
                      {l.title}
                      {meta?.status === "stale" && <span className="pill pill-stale" title={meta.error ?? ""}>stale</span>}
                    </span>
                    <span className="layer-blurb">{l.blurb}</span>
                    <span className="layer-stat">
                      <span>{layerStat(l.key)}</span>
                      {meta && meta.status !== "pending" && (
                        <a href={`data/${l.file}.geojson`} download onClick={(e) => e.stopPropagation()} aria-label={`Download ${l.title} as GeoJSON`}>
                          GeoJSON ↓
                        </a>
                      )}
                    </span>
                  </span>
                  <span className="toggle" aria-hidden="true" />
                </label>
              </li>
            );
          })}
        </ul>
      </section>

      {counts && counts.biggest.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Largest plumes, {rangeText}</h2>
            <span className="muted">by estimated rate</span>
          </div>
          <ol className="ranked">
            {counts.biggest.map((f) => (
              <li key={f.properties.id}>
                <button onClick={() => focusPlume(f.geometry.coordinates[0], f.geometry.coordinates[1])}>
                  <span className="rank-val">{f.properties.emission?.toLocaleString() ?? "?"} <small>kg/h</small></span>
                  <span className="rank-meta">{f.properties.date} · {f.properties.instrument}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      {collapsed && (
        <button className="peek expand-cta" onClick={() => setCollapsed(false)}>
          Layers, time range &amp; biggest plumes <span aria-hidden="true">▴</span>
        </button>
      )}

      <footer>
        <button className="link" onClick={onMethods}>How this works &amp; what it can&apos;t tell you</button>
        <span className="muted">Updated {fmtRelative(data?.manifest.generated_at)}</span>
      </footer>
    </aside>
  );
}
