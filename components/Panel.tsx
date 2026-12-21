"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AddressSearch from "./AddressSearch";
import { cutoffTs, fmtKm, fmtRelative, plumeRangeLabel, summarizeNearby } from "@/lib/geo";
import type { FlareProps, LayerKey, Place, PlumeRange, RadarData, Window } from "@/lib/types";

type LayerInfo = { what: string; read: string; how: string };

const INFO: Record<LayerKey, LayerInfo> = {
  plumes: {
    what: "A single methane leak caught in the act: a cloud of gas escaping from a well pad, pipeline, compressor or tank.",
    read: "Each violet dot is one detection. Bigger dots mean a higher estimated leak rate in kilograms per hour. Tap a dot for the rate, date and instrument.",
    how: "Seen by the Tanager-1 satellite, NASA's EMIT and research aircraft. They only see a spot when they pass over it, so plumes are snapshots, not a live feed.",
  },
  flares: {
    what: "Places where gas is being burned off in an open flame instead of being sold or piped away.",
    read: "Each orange dot is a flare site. A brighter glow means it burned on more of the nights in your flare time window.",
    how: "Night-time heat detections from the VIIRS sensors on three weather satellites (NASA FIRMS). Hits within 500 m are grouped into one site.",
  },
  no2: {
    what: "Nitrogen dioxide, a lung irritant from engines, compressors and flares that also helps form ozone smog.",
    read: "Darker teal squares mean more NO₂ in the air column above that spot, averaged over the last 30 days. Compare an area with the median in the legend. The grid is about 2.5 km across all of Texas.",
    how: "Measured daily by TROPOMI on Copernicus Sentinel-5P, gridded at about 2.5 km. It describes the whole air column, not street-level air.",
  },
  ch4: {
    what: "Background methane building up over whole regions, from many sources at once: oil fields, landfills, cattle and wetlands.",
    read: "Darker magenta squares mean more methane, averaged over 60 days. It shows where gas collects, not which site released it. Turn it on with plumes off to see the pattern.",
    how: "Measured by TROPOMI on Sentinel-5P, gridded at about 5 km. Clouds and bright desert ground leave gaps.",
  },
  quakes: {
    what: "Earthquakes of magnitude 2 and up since 2017. West Texas went from a handful a year to hundreds, and state studies tie many of them to wastewater injected deep underground.",
    read: "Each cyan ring is one quake; bigger rings are stronger. Tap one for its size, depth and how many disposal wells lie within 10 km. Nearby wells are context: they do not prove a well caused that quake.",
    how: "USGS earthquake catalogue, which includes the TexNet seismic network run by the Bureau of Economic Geology at UT Austin. Refreshed daily.",
  },
  disposal: {
    what: "Wells that pump fluid back underground: mostly salty wastewater that comes up with oil, plus water injected to push more oil out.",
    read: "Each small gray dot is one injection or disposal well. Turn it on with earthquakes to see where the two overlap.",
    how: "Texas Railroad Commission well map, every well whose map symbol is an injection or disposal type. Refreshed weekly. It shows where wells are, not how much each one injects.",
  },
};

const LAYERS: { key: LayerKey; title: string; blurb: string; swatch: string; file: string; fmt: string }[] = [
  { key: "plumes", title: "Methane plumes", blurb: "Leaks seen from orbit and aircraft", swatch: "swatch-plume", file: "plumes.geojson", fmt: "GeoJSON" },
  { key: "flares", title: "Gas flares", blurb: "Night-time heat sources", swatch: "swatch-flare", file: "flares.geojson", fmt: "GeoJSON" },
  { key: "no2", title: "Nitrogen dioxide", blurb: "30-day average, ~2.5 km grid statewide", swatch: "swatch-no2", file: "no2.grid.json", fmt: "Grid" },
  { key: "ch4", title: "Regional methane", blurb: "60-day average, ~5 km grid statewide", swatch: "swatch-ch4", file: "ch4.grid.json", fmt: "Grid" },
  { key: "quakes", title: "Earthquakes", blurb: "Magnitude 2+ since 2017", swatch: "swatch-quake", file: "quakes.geojson", fmt: "GeoJSON" },
  { key: "disposal", title: "Disposal wells", blurb: "Injection and wastewater disposal wells", swatch: "swatch-disposal", file: "disposal.json", fmt: "JSON" },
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
  onFrame: (bbox: [number, number, number, number]) => void;
  onMethods: () => void;
  radiusKm: number;
  isMobile: boolean;
}

export default function Panel(props: Props) {
  const { data, visible, setVisible, window, setWindow, plumeRange, setPlumeRange, place, setPlace, onFocus, onMethods, radiusKm } = props;
  const rangeText = plumeRangeLabel(plumeRange);
  const { isMobile } = props;
  const [collapsed, setCollapsed] = useState(false);
  const [help, setHelp] = useState<string | null>(null);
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
    if (key === "quakes") {
      const max = (meta as { max_mag?: number | null }).max_mag;
      return `${(meta.count ?? 0).toLocaleString()} quakes${max ? `, largest M${max}` : ""}`;
    }
    if (key === "disposal") return `${(meta.count ?? 0).toLocaleString()} wells`;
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
        <p className="kicker"><span className="pulse" /> Live map</p>
        <h1>What&apos;s near you?</h1>
        <p className="lede">Search an address, school or town, or tap any dot on the map.</p>
        <p className="coverage-note">
          <span className="coverage-chip">Coverage</span> All of Texas. Shaded orange areas are hotspots, where
          satellites see the most plumes and flares. The dashed box marks the Permian Basin.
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
                NO₂ here is <b>{Math.round((nearby.no2 / nearby.no2Median) * 100)}%</b> of {nearby.medianLabel}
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
          <button className="help-btn" onClick={() => setHelp(help === "time" ? null : "time")} aria-expanded={help === "time"}>
            {help === "time" ? "Hide help" : "What's this?"}
          </button>
        </div>
        {help === "time" && (
          <div className="help-box">
            <p><b>Flares</b> shows sites that burned on at least one night in the last 7, 30 or 90 days.</p>
            <p><b>Plumes</b> shows leaks detected in the last 90 days, the last year, or ever. Instruments only pass overhead now and then, so a longer range shows more.</p>
          </div>
        )}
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
          <span className="muted">tap ⓘ to learn more</span>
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
                      <button
                        className={`info-btn ${help === l.key ? "on" : ""}`}
                        onClick={(e) => {
                          e.preventDefault();
                          setHelp(help === l.key ? null : l.key);
                        }}
                        aria-expanded={help === l.key}
                        aria-label={`About the ${l.title} layer`}
                      >
                        i
                      </button>
                      {meta?.status === "stale" && <span className="pill pill-stale" title={meta.error ?? ""}>stale</span>}
                    </span>
                    <span className="layer-blurb">{l.blurb}</span>
                    <span className="layer-stat">
                      <span>{layerStat(l.key)}</span>
                      {meta && meta.status !== "pending" && (
                        <a href={`data/${l.file}`} download onClick={(e) => e.stopPropagation()} aria-label={`Download ${l.title} as ${l.fmt}`}>
                          {l.fmt} ↓
                        </a>
                      )}
                    </span>
                  </span>
                  <span className="toggle" aria-hidden="true" />
                </label>
                {help === l.key && (
                  <dl className="layer-info">
                    <dt>What it is</dt>
                    <dd>{INFO[l.key].what}</dd>
                    <dt>How to read it</dt>
                    <dd>{INFO[l.key].read}</dd>
                    <dt>Where it comes from</dt>
                    <dd>{INFO[l.key].how}</dd>
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {data && data.hotspots.features.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Hotspots across Texas</h2>
            <span className="muted">densest detections</span>
          </div>
          <ol className="ranked hotspots">
            {data.hotspots.features.map((f) => {
              const p = f.properties;
              const bbox = (typeof p.bbox === "string" ? JSON.parse(p.bbox) : p.bbox) as [number, number, number, number];
              return (
                <li key={p.rank}>
                  <button onClick={() => { props.onFrame(bbox); if (isMobile) setCollapsed(true); }}>
                    <span className="rank-val"><span className="hs-rank">{p.rank}</span> {p.name}</span>
                    <span className="rank-meta">{p.plumes.toLocaleString()} plumes in the last year · {p.flares} active flare sites</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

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
