"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";
import { BASIN, TEXAS, circle, cutoffTs } from "@/lib/geo";
import { paint } from "@/lib/grid";
import type { View } from "@/lib/share";
import type { FlareProps, LayerKey, Place, PlumeProps, PlumeRange, QuakeProps, RadarData, Window, OperatorMatch } from "@/lib/types";
import { QUAKE_WELL_RADIUS_KM, toCollection, wellsNear, type DisposalData } from "@/lib/quakes";
import { useTheme, type Theme } from "@/lib/theme";

// OpenFreeMap: free, no API key. (CARTO's CDN now returns "API KEY REQUIRED"
// watermarked tiles to keyless requests, with HTTP 200, so it fails silently.)
const BASEMAP: Record<Theme, string> = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

// Used if the basemap can't load, so the data still shows on a plain canvas.
const fallbackStyle = (t: Theme): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": t === "dark" ? "#1c1b18" : "#ece9e3" } }],
});

const styleCache: Partial<Record<Theme, StyleSpecification>> = {};
async function loadBasemap(t: Theme): Promise<StyleSpecification> {
  if (styleCache[t]) return styleCache[t]!;
  try {
    const res = await fetch(BASEMAP[t]);
    if (res.ok) return (styleCache[t] = (await res.json()) as StyleSpecification);
  } catch {
    /* fall through */
  }
  return fallbackStyle(t);
}

// Colours of the layers this site draws, per theme. Dark-mode data colours were
// re-checked with the dataviz palette validator on the dark panel surface (#1a1917).
type PaintProp = Parameters<maplibregl.Map["setPaintProperty"]>[1];
type PaintSet = [layer: string, prop: PaintProp, value: string][];
const THEME_PAINT: Record<Theme, PaintSet> = {
  light: [
    ["texas-edge", "line-color", "#111111"],
    ["coverage-edge", "line-color", "#111111"],
    ["outside-texas", "fill-color", "#f4f2ee"],
    ["place-ring-fill", "fill-color", "#111111"],
    ["place-ring-line", "line-color", "#111111"],
    ["hotspots-fill", "fill-color", "#e5480b"],
    ["hotspots-edge", "line-color", "#b8390a"],
    ["flares-glow", "circle-color", "#ff6a1f"],
    ["flares", "circle-color", "#e5480b"],
    ["flares", "circle-stroke-color", "#ffffff"],
    ["plumes-halo", "circle-color", "#7c3aed"],
    ["plumes", "circle-color", "#7c3aed"],
    ["plumes", "circle-stroke-color", "#ffffff"],
    ["quakes", "circle-color", "#0891b2"],
    ["quakes", "circle-stroke-color", "#0891b2"],
    ["disposal", "circle-color", "#57534e"],
  ],
  dark: [
    ["texas-edge", "line-color", "#f4f2ee"],
    ["coverage-edge", "line-color", "#f4f2ee"],
    ["outside-texas", "fill-color", "#0b0a09"],
    ["place-ring-fill", "fill-color", "#f4f2ee"],
    ["place-ring-line", "line-color", "#f4f2ee"],
    ["hotspots-fill", "fill-color", "#f2622a"],
    ["hotspots-edge", "line-color", "#f2622a"],
    ["flares-glow", "circle-color", "#ff7a3d"],
    ["flares", "circle-color", "#f2622a"],
    ["flares", "circle-stroke-color", "#1a1917"],
    ["plumes-halo", "circle-color", "#9b7ff2"],
    ["plumes", "circle-color", "#9b7ff2"],
    ["plumes", "circle-stroke-color", "#1a1917"],
    ["quakes", "circle-color", "#12a8c2"],
    ["quakes", "circle-stroke-color", "#12a8c2"],
    ["disposal", "circle-color", "#a8a29e"],
  ],
};
function applyThemePaint(map: maplibregl.Map, t: Theme) {
  for (const [id, prop, value] of THEME_PAINT[t]) {
    if (map.getLayer(id) && map.getPaintProperty(id, prop) !== value) map.setPaintProperty(id, prop, value);
  }
}

// The map opens on all of Texas; the Permian stays outlined and one tap away.
const COVERAGE = TEXAS;
// Loose enough that a phone can still frame all of Texas.
const MAX_BOUNDS: [number, number, number, number] = [-118, 18, -82, 43];
const coveragePadding = (phone: boolean) =>
  phone ? { top: 50, left: 12, right: 12, bottom: 150 } : { top: 40, left: 420, right: 40, bottom: 40 };

const DEFAULT_RANGE = {
  no2: { p5: 15, p95: 70 },
  ch4: { p5: 1880, p95: 1960 },
};

interface Props {
  initialView: View | null;
  onView: (v: View, byUser: boolean) => void;
  data: RadarData | null;
  visible: Record<LayerKey, boolean>;
  window: Window;
  plumeRange: PlumeRange;
  place: Place | null;
  focus: { lon: number; lat: number; id: number } | null;
  frame: { bbox: [number, number, number, number]; id: number } | null;
  radiusKm: number;
  isMobile: boolean;
  fullscreen: boolean;
}

type RGBA = [number, number, number, number];
const STOPS: Record<Theme, Record<"no2" | "ch4", RGBA[]>> = {
  light: {
    no2: [[14, 124, 123, 0], [14, 124, 123, 0.22], [14, 124, 123, 0.45], [6, 78, 77, 0.7]],
    ch4: [[162, 28, 175, 0], [162, 28, 175, 0.2], [162, 28, 175, 0.42], [91, 10, 99, 0.64]],
  },
  // On a dark map, more is lighter.
  dark: {
    no2: [[45, 212, 191, 0], [45, 212, 191, 0.2], [45, 212, 191, 0.4], [153, 246, 228, 0.66]],
    ch4: [[217, 70, 239, 0], [217, 70, 239, 0.2], [217, 70, 239, 0.4], [240, 171, 252, 0.62]],
  },
};

function rangeFor(key: "no2" | "ch4", data: RadarData): [number, number] {
  const meta = data.manifest.layers[key];
  const lo = meta?.p5 ?? DEFAULT_RANGE[key].p5;
  let hi = meta?.p95 ?? DEFAULT_RANGE[key].p95;
  if (hi <= lo) hi = lo + 1;
  return [lo, hi];
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

// MapLibre hands nested properties back as JSON strings.
function opsOf(p: { ops?: OperatorMatch[] | string }): OperatorMatch[] | null {
  if (p.ops == null) return null;
  if (typeof p.ops !== "string") return p.ops;
  try {
    return JSON.parse(p.ops) as OperatorMatch[];
  } catch {
    return null;
  }
}

function fmtM(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

function operatorsBlock(p: { ops?: OperatorMatch[] | string; wells?: number }, radiusM: number): string {
  const ops = opsOf(p);
  if (ops == null) return "";
  if (!ops.length)
    return `<div class="pop-ops"><div class="pop-ops-h">Wells within ${fmtM(radiusM)}</div><div class="pop-ops-none">No active wells on record. The source may be a pipeline or facility.</div></div>`;
  const rows = ops
    .map(([name, n, d]) => `<li><span class="op-name">${esc(name)}</span><span class="op-meta">${n} well${n === 1 ? "" : "s"} · nearest ${fmtM(d)}</span></li>`)
    .join("");
  return `<div class="pop-ops"><div class="pop-ops-h">Operators of wells within ${fmtM(radiusM)}</div><ul>${rows}</ul>
    <div class="pop-ops-note">${p.wells ?? 0} active well${p.wells === 1 ? "" : "s"} nearby. Being nearby does not make an operator the source.</div></div>`;
}

// Compact card shown on mouse hover: what it is plus the top nearby operators.
function hoverCard(kind: "flare" | "plume", p: { ops?: OperatorMatch[] | string; wells?: number }, headline: string): string {
  const ops = opsOf(p);
  let body: string;
  if (ops == null) body = `<div class="hov-none">Operator data not loaded</div>`;
  else if (!ops.length) body = `<div class="hov-none">No active wells within ${kind === "flare" ? "750 m" : "500 m"}</div>`;
  else
    body =
      `<ul>${ops
        .slice(0, 3)
        .map(([name, n, d]) => `<li><span class="op-name">${esc(name)}</span><span class="op-meta">${n} well${n === 1 ? "" : "s"} · ${fmtM(d)}</span></li>`)
        .join("")}</ul>`;
  return `<div class="hov">
    <div class="pop-kicker pop-${kind}">${kind === "flare" ? "Flare site" : "Methane plume"} · ${esc(headline)}</div>
    <div class="hov-h">Nearby well operators</div>
    ${body}
    <div class="hov-foot">Click for details · nearby ≠ source</div>
  </div>`;
}

function plumePopup(p: PlumeProps): string {
  const rate =
    p.emission != null
      ? `<div class="pop-big">${p.emission.toLocaleString()}<span> kg/h</span></div>` +
        (p.uncertainty != null ? `<div class="pop-sub">± ${p.uncertainty.toLocaleString()} kg/h estimated</div>` : "")
      : `<div class="pop-big">Rate not estimated</div>`;
  return `<div class="pop">
    <div class="pop-kicker pop-plume">Methane plume</div>
    ${rate}
    <dl>
      <dt>Seen</dt><dd>${esc(p.date)}</dd>
      <dt>By</dt><dd>${esc(p.instrument)}</dd>
      <dt>Sector</dt><dd>${esc(p.sector)}</dd>
      ${p.wind ? `<dt>Wind</dt><dd>${p.wind} m/s</dd>` : ""}
      <dt>Quality</dt><dd>${esc(p.quality)}</dd>
    </dl>
    ${operatorsBlock(p, 500)}
    <div class="pop-note">A detection near this spot, not a finding about any operator.<br/>Sources: Carbon Mapper; wells from Texas RRC / NM OCD</div>
  </div>`;
}

function flarePopup(p: FlareProps, window: Window): string {
  const n = p[`n${window}` as const];
  const frp = p[`frp${window}` as const];
  return `<div class="pop">
    <div class="pop-kicker pop-flare">Night-time heat source</div>
    <div class="pop-big">${n}<span> of the last ${window} nights</span></div>
    <dl>
      <dt>Avg. power</dt><dd>${frp} MW radiative</dd>
      <dt>Last seen</dt><dd>${esc(p.last_seen)}</dd>
      <dt>First seen</dt><dd>${esc(p.first_seen)}</dd>
    </dl>
    ${operatorsBlock(p, 750)}
    <div class="pop-note">In Texas oil and gas fields, persistent night hot spots are almost always gas flares; near refineries and plants they can be industrial flares.<br/>Sources: NASA FIRMS, VIIRS; wells from Texas RRC / NM OCD</div>
  </div>`;
}

function quakePopup(p: QuakeProps, near: { count: number; nearestKm: number | null } | null): string {
  const wells = !near
    ? `<div class="pop-ops"><div class="pop-ops-head">Disposal wells nearby</div><p class="pop-ops-none">Loading well locations…</p></div>`
    : `<div class="pop-ops"><div class="pop-ops-head">Disposal wells within ${QUAKE_WELL_RADIUS_KM} km</div><p class="pop-ops-none">${
        near.count ? `${near.count.toLocaleString()} wells, nearest ${near.nearestKm! < 1 ? "under 1" : near.nearestKm!.toFixed(1)} km away.` : "None on the Railroad Commission map."
      }</p></div>`;
  return `<div class="pop">
    <div class="pop-kicker pop-quake">Earthquake</div>
    <div class="pop-big">M${p.mag.toFixed(1)}<span> on ${esc(p.date)}</span></div>
    <dl>
      ${p.depth_km != null ? `<dt>Depth</dt><dd>${p.depth_km} km</dd>` : ""}
      ${p.place ? `<dt>Where</dt><dd>${esc(p.place)}</dd>` : ""}
      <dt>Network</dt><dd>${p.net === "tx" ? "TexNet" : esc(p.net.toUpperCase() || "USGS")}</dd>
    </dl>
    ${wells}
    <div class="pop-note">Wells nearby are context, not cause. State studies link many West Texas quakes to deep wastewater disposal, but one quake can't be pinned on one well from a map.<br/>Sources: USGS / TexNet; wells from Texas RRC</div>
  </div>`;
}

export default function RadarMap({ initialView, onView, data, visible, window, plumeRange, place, focus, frame, radiusKm, isMobile, fullscreen }: Props) {
  const mobileRef = useRef(isMobile);
  mobileRef.current = isMobile;
  // Keep flown-to points clear of the panel: left side on desktop, bottom sheet on phones.
  const padding = () =>
    mobileRef.current
      ? { top: 60, left: 20, right: 20, bottom: Math.round(globalThis.innerHeight * 0.42) }
      : { top: 40, left: 420, right: 40, bottom: 40 };
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const placeRef = useRef(place);
  placeRef.current = place;
  // Once the map has opened on a shared view, don't snap it back to the default framing.
  const keepViewRef = useRef(!!initialView);
  const userMoveRef = useRef(false);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const dataRef = useRef(data);
  dataRef.current = data;
  const windowRef = useRef(window);
  windowRef.current = window;
  const theme = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const mapThemeRef = useRef<Theme | null>(null);
  // Ids of the basemap's own layers and sources, so a theme swap can keep ours.
  const baseIdsRef = useRef<{ layers: Set<string>; sources: Set<string> }>({ layers: new Set(), sources: new Set() });

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    let cancelled = false;
    let map: maplibregl.Map | null = null;

    (async () => {
      const startTheme = themeRef.current;
      const style = await loadBasemap(startTheme);
      mapThemeRef.current = startTheme;
      baseIdsRef.current = { layers: new Set(style.layers.map((l) => l.id)), sources: new Set(Object.keys(style.sources)) };
      if (cancelled || !container.current) return;
      maplibregl.setWorkerUrl(new URL("maplibre-gl-worker.mjs", document.baseURI).href);
      map = new maplibregl.Map({
        container: container.current,
        style,
        ...(initialView
          ? { center: [initialView.lon, initialView.lat] as [number, number], zoom: initialView.zoom }
          : { bounds: COVERAGE, fitBoundsOptions: { padding: coveragePadding(globalThis.matchMedia("(max-width: 760px)").matches) } }),
        maxBounds: MAX_BOUNDS,
        minZoom: 3.5,
        maxZoom: 15,
        attributionControl: false,
        dragRotate: false,
        // The map sits inside a scrolling page: page scroll stays page scroll,
        // Ctrl/⌘ + scroll (or two fingers on a phone) moves the map.
        cooperativeGestures: true,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      const phone = globalThis.matchMedia("(max-width: 760px)").matches;
      map.addControl(new maplibregl.AttributionControl({ compact: true }), phone ? "top-left" : "bottom-right");
      if (!phone) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
      // byUser: a drag/zoom, or a move the visitor asked for (buttons, search, hotspots),
      // as opposed to the map framing itself on load or resize.
      const report = (e?: { originalEvent?: unknown }) => {
        if (!map) return;
        const c = map.getCenter();
        const byUser = !!e?.originalEvent || userMoveRef.current;
        userMoveRef.current = false;
        onViewRef.current({ lon: c.lng, lat: c.lat, zoom: map.getZoom() }, byUser);
      };
      map.on("moveend", report);
      map.on("load", () => {
        report();
        mapRef.current = map;
        setMapReady(true);
      });
    })();

    return () => {
      cancelled = true;
      mapRef.current = null;
      setMapReady(false);
      setInstalled(false);
      map?.remove();
    };
  }, []);

  // Air grids: painted once into images (a few hundred KB of data instead of 100k polygons).
  const ensureGrid = (map: maplibregl.Map, key: "no2" | "ch4", before?: string) => {
    if (map.getLayer(key) || !dataRef.current) return;
    const [lo, hi] = rangeFor(key, dataRef.current);
    const img = paint(dataRef.current[key], lo, hi, STOPS[mapThemeRef.current ?? themeRef.current][key]);
    if (!img) return;
    map.addSource(key, { type: "image", url: img.url, coordinates: img.coordinates });
    const opacity: ExpressionSpecification = ["interpolate", ["linear"], ["zoom"], 7, 0.95, 10, 0.6, 13, 0.32];
    map.addLayer({ id: key, type: "raster", source: key, paint: { "raster-opacity": opacity, "raster-resampling": "nearest", "raster-fade-duration": 0 } }, before && map.getLayer(before) ? before : undefined);
  };

  // Add sources and layers once both the map and the data are ready.
  useEffect(() => {
    const map = mapRef.current;
    if (!data || !mapReady || !map) return;

    const install = (map: maplibregl.Map) => {
      if (map.getSource("plumes")) return;
      const firstLabel = map.getStyle().layers?.find((l: { type: string; id: string }) => l.type === "symbol")?.id;

      map.addSource("hotspots", { type: "geojson", data: data.hotspots });
      map.addSource("flares", { type: "geojson", data: data.flares });
      map.addSource("plumes", { type: "geojson", data: data.plumes });
      map.addSource("place-ring", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const [w, so, e, n] = BASIN;
      map.addSource("coverage", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[w, so], [w, n], [e, n], [e, so], [w, so]]] } },
          ],
        },
      });
      // Texas: fade everything outside the state and draw its border.
      map.addSource("texas", { type: "geojson", data: "data/texas.geojson" });
      map.addLayer({ id: "texas-edge", type: "line", source: "texas", paint: { "line-color": "#111111", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.8, 8, 1.4], "line-opacity": 0.45 } });
      void fetch("data/texas.geojson")
        .then((r) => (r.ok ? r.json() : null))
        .then((tx) => {
          const ring = tx?.features?.[0]?.geometry?.coordinates?.[0];
          if (!ring || !map.getStyle()) return;
          map.addSource("outside-texas", {
            type: "geojson",
            data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ring] } },
          });
          map.addLayer({ id: "outside-texas", type: "fill", source: "outside-texas", paint: { "fill-color": "#f4f2ee", "fill-opacity": 0.5 } }, map.getLayer("hotspots-fill") ? "hotspots-fill" : undefined);
          applyThemePaint(map, mapThemeRef.current ?? "light");
        })
        .catch(() => {});
      // The Permian Basin box stays drawn at every zoom.
      map.addLayer({ id: "coverage-edge", type: "line", source: "coverage", paint: { "line-color": "#111111", "line-width": 1.2, "line-dasharray": [4, 3], "line-opacity": 0.7 } });
      const tag = document.createElement("div");
      tag.className = "coverage-tag";
      tag.textContent = "Permian Basin";
      new maplibregl.Marker({ element: tag, anchor: "bottom-left" }).setLngLat([w, n]).addTo(map);

      // Air grids are painted only when first switched on (regional methane starts off).
      for (const key of ["no2", "ch4"] as const) if (visibleRef.current[key]) ensureGrid(map, key, firstLabel);

      // Hotspots: where detections are densest. Soft fill, dashed edge, a label you can tap.
      map.addLayer({ id: "hotspots-fill", type: "fill", source: "hotspots", paint: { "fill-color": "#e5480b", "fill-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.1, 9, 0.05, 12, 0.0], "fill-antialias": false } }, firstLabel);
      map.addLayer({ id: "hotspots-edge", type: "line", source: "hotspots", paint: { "line-color": "#b8390a", "line-width": 1, "line-opacity": ["interpolate", ["linear"], ["zoom"], 4, 0.5, 10, 0.25] } }, firstLabel);
      for (const f of data.hotspots.features) {
        const p = f.properties;
        const center = typeof p.center === "string" ? JSON.parse(p.center) : p.center;
        const bbox = typeof p.bbox === "string" ? JSON.parse(p.bbox) : p.bbox;
        const el = document.createElement("button");
        el.className = "hotspot-tag";
        el.type = "button";
        el.innerHTML = `<span class="hs-rank">${p.rank}</span><span class="hs-name">${esc(p.name)}</span><span class="sr-only">, zoom to this hotspot</span>`;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          userMoveRef.current = true;
          map.fitBounds(bbox, { padding: padding(), duration: 900 });
        });
        el.title = p.name;
        new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat(center).addTo(map);
      }
      // At statewide zoom the Permian's two hotspots sit side by side, so show just
      // the numbered badges until the map is zoomed in enough for names to fit.
      const syncLabels = () => map.getContainer().classList.toggle("hotspots-compact", map.getZoom() < 6.6);
      syncLabels();
      map.on("zoomend", syncLabels);

      map.addLayer({
        id: "place-ring-fill",
        type: "fill",
        source: "place-ring",
        paint: { "fill-color": "#111111", "fill-opacity": 0.035 },
      });
      map.addLayer({
        id: "place-ring-line",
        type: "line",
        source: "place-ring",
        paint: { "line-color": "#111111", "line-width": 1.2, "line-dasharray": [2, 2], "line-opacity": 0.6 },
      });

      map.addLayer({
        id: "flares-glow",
        type: "circle",
        source: "flares",
        paint: {
          "circle-color": "#ff6a1f",
          "circle-blur": 1,
          "circle-opacity": 0.4,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 6, 10, 18, 14, 34],
        },
      });
      map.addLayer({
        id: "flares",
        type: "circle",
        source: "flares",
        paint: {
          "circle-color": "#e5480b",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 6, 0.5, 10, 1.2],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 10, 4.5, 14, 7.5],
        },
      });

      map.addLayer({
        id: "plumes-halo",
        type: "circle",
        source: "plumes",
        paint: {
          "circle-color": "#7c3aed",
          "circle-opacity": 0.14,
          "circle-blur": 0.6,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["interpolate", ["linear"], ["coalesce", ["get", "emission"], 200], 100, 2.8, 500, 4.9, 2000, 8.4, 10000, 14.0], 8, ["interpolate", ["linear"], ["coalesce", ["get", "emission"], 200], 100, 8, 500, 14, 2000, 24, 10000, 40]],
        },
      });
      map.addLayer({
        id: "plumes",
        type: "circle",
        source: "plumes",
        paint: {
          "circle-color": "#7c3aed",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1.5,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["interpolate", ["linear"], ["coalesce", ["get", "emission"], 200], 100, 1.0, 500, 1.8, 2000, 2.8, 10000, 4.5], 8, ["interpolate", ["linear"], ["coalesce", ["get", "emission"], 200], 100, 3, 500, 5, 2000, 8, 10000, 13]],
        },
      });

      const popup = new maplibregl.Popup({ closeButton: true, maxWidth: "min(280px, 86vw)", className: "radar-popup", focusAfterOpen: false });
      map.on("click", "plumes", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        popup.setLngLat(e.lngLat).setHTML(plumePopup(f.properties as unknown as PlumeProps)).addTo(map);
      });
      map.on("click", "flares", (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ["plumes"] }).length) return;
        const f = e.features?.[0];
        if (!f) return;
        popup.setLngLat(e.lngLat).setHTML(flarePopup(f.properties as unknown as FlareProps, windowRef.current)).addTo(map);
      });
      map.on("click", "quakes", (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ["plumes", "flares"].filter((l) => map.getLayer(l)) }).length) return;
        const f = e.features?.[0];
        if (!f) return;
        const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
        const props = f.properties as unknown as QuakeProps;
        const render = () => {
          const pts = disposalRef.current?.points;
          popup.setLngLat(e.lngLat).setHTML(quakePopup(props, pts ? wellsNear(pts, lon, lat) : null)).addTo(map);
        };
        render();
        if (!disposalRef.current) void loadDisposal().then(() => popup.isOpen() && render());
      });
      for (const id of ["plumes", "flares", "quakes"]) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }

      // Hover preview with nearby operators, only on devices with a real mouse.
      if (globalThis.matchMedia?.("(hover: hover) and (pointer: fine)").matches) {
        const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, maxWidth: "260px", className: "radar-popup radar-hover", offset: 12, focusAfterOpen: false });
        let hoverKey = "";
        const showHover = (e: maplibregl.MapLayerMouseEvent, kind: "flare" | "plume") => {
          if (popup.isOpen()) return;
          if (kind === "flare" && map.queryRenderedFeatures(e.point, { layers: ["plumes"] }).length) return;
          const f = e.features?.[0];
          if (!f) return;
          const key = `${kind}:${f.id ?? JSON.stringify((f.geometry as GeoJSON.Point).coordinates)}`;
          if (key !== hoverKey) {
            hoverKey = key;
            const headline =
              kind === "flare"
                ? `${(f.properties as unknown as FlareProps)[`n${windowRef.current}` as const]} of ${windowRef.current} nights`
                : (f.properties as unknown as PlumeProps).date;
            hover.setHTML(hoverCard(kind, f.properties as { ops?: string; wells?: number }, headline));
          }
          hover.setLngLat(e.lngLat);
          if (!hover.isOpen()) hover.addTo(map);
        };
        const hideHover = () => {
          hoverKey = "";
          hover.remove();
        };
        map.on("mousemove", "flares", (e) => showHover(e, "flare"));
        map.on("mousemove", "plumes", (e) => showHover(e, "plume"));
        map.on("mouseleave", "flares", hideHover);
        map.on("mouseleave", "plumes", hideHover);
        map.on("click", hideHover);
        map.on("movestart", hideHover);
      }
    };

    install(map);
    setInstalled(true);
  }, [data, mapReady]);

  // Earthquakes and disposal wells load only when first switched on.
  const disposalRef = useRef<DisposalData | null>(null);
  const disposalLoading = useRef<Promise<void> | null>(null);
  const loadDisposal = () => {
    disposalLoading.current ??= fetch("data/disposal.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DisposalData | null) => {
        if (d?.points) disposalRef.current = d;
      })
      .catch(() => undefined);
    return disposalLoading.current;
  };
  const ensureContextLayers = (map: maplibregl.Map) => {
    const below = map.getLayer("flares-glow") ? "flares-glow" : undefined;
    if (visibleRef.current.quakes && !map.getSource("quakes")) {
      map.addSource("quakes", { type: "geojson", data: "data/quakes.geojson" });
      map.addLayer({
        id: "quakes",
        type: "circle",
        source: "quakes",
        layout: { "circle-sort-key": ["get", "mag"] },
        paint: {
          "circle-color": "#0891b2",
          "circle-opacity": 0.16,
          "circle-stroke-color": "#0891b2",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 1, 9, 1.6],
          "circle-radius": ["interpolate", ["linear"], ["zoom"],
            5, ["interpolate", ["linear"], ["get", "mag"], 2, 1.5, 3, 3, 4, 6, 5.5, 11],
            9, ["interpolate", ["linear"], ["get", "mag"], 2, 4, 3, 7, 4, 13, 5.5, 24]],
        },
      }, below);
    }
    if (visibleRef.current.disposal && !map.getSource("disposal")) {
      map.addSource("disposal", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "disposal",
        type: "circle",
        source: "disposal",
        paint: {
          "circle-color": "#57534e",
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0.35, 10, 0.7],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 0.7, 8, 1.4, 12, 3],
        },
      }, map.getLayer("quakes") ? "quakes" : below);
      void loadDisposal().then(() => {
        const src = map.getSource("disposal") as maplibregl.GeoJSONSource | undefined;
        if (src && disposalRef.current) src.setData(toCollection(disposalRef.current));
      });
    }
  };

  // Keep visibility and time filters in sync with the controls.
  useEffect(() => {
    const map = mapRef.current;
    if (!installed || !map || !map.getLayer("plumes")) return;
    const show = (id: string, on: boolean) => map.getLayer(id) && map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    for (const key of ["no2", "ch4"] as const) if (visible[key]) ensureGrid(map, key, "hotspots-fill");
    show("no2", visible.no2);
    show("ch4", visible.ch4);
    show("flares", visible.flares);
    show("flares-glow", visible.flares);
    show("plumes", visible.plumes);
    show("plumes-halo", visible.plumes);
    ensureContextLayers(map);
    show("quakes", visible.quakes);
    show("disposal", visible.disposal);
    applyThemePaint(map, mapThemeRef.current ?? "light");

    const plumeFilter: ExpressionSpecification = [">=", ["get", "ts"], cutoffTs(plumeRange)];
    map.setFilter("plumes", plumeFilter);
    map.setFilter("plumes-halo", plumeFilter);
    const nKey = `n${window}`;
    const flareFilter: ExpressionSpecification = [">", ["get", nKey], 0];
    map.setFilter("flares", flareFilter);
    map.setFilter("flares-glow", flareFilter);
    map.setPaintProperty("flares-glow", "circle-opacity", [
      "interpolate", ["linear"], ["/", ["get", nKey], window], 0, 0.12, 0.5, 0.35, 1, 0.6,
    ]);
  }, [visible, window, plumeRange, installed]);

  // Light/dark: swap the basemap, keep every layer this site added, recolour them.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || mapThemeRef.current === theme) return;
    let cancelled = false;
    void loadBasemap(theme).then((next) => {
      if (cancelled || mapRef.current !== map) return;
      // The air grids are painted images; repaint them in the new theme's ramp.
      for (const key of ["no2", "ch4"] as const) {
        if (map.getLayer(key)) map.removeLayer(key);
        if (map.getSource(key)) map.removeSource(key);
      }
      const base = baseIdsRef.current;
      mapThemeRef.current = theme;
      baseIdsRef.current = { layers: new Set(next.layers.map((l) => l.id)), sources: new Set(Object.keys(next.sources)) };
      map.setStyle(next, {
        diff: false,
        transformStyle: (prev, fresh) => {
          if (!prev) return fresh;
          const ours = Object.fromEntries(Object.entries(prev.sources).filter(([id]) => !base.sources.has(id)));
          const firstPrevLabel = prev.layers.findIndex((l) => base.layers.has(l.id) && l.type === "symbol");
          const below: typeof prev.layers = [];
          const above: typeof prev.layers = [];
          prev.layers.forEach((l, i) => {
            if (base.layers.has(l.id)) return;
            (firstPrevLabel >= 0 && i < firstPrevLabel ? below : above).push(l);
          });
          const cut = fresh.layers.findIndex((l) => l.type === "symbol");
          const at = cut < 0 ? fresh.layers.length : cut;
          return {
            ...fresh,
            sources: { ...fresh.sources, ...ours },
            layers: [...fresh.layers.slice(0, at), ...below, ...fresh.layers.slice(at), ...above],
          };
        },
      });
      map.once("style.load", () => {
        if (cancelled) return;
        applyThemePaint(map, theme);
        for (const key of ["no2", "ch4"] as const) {
          if (!visibleRef.current[key]) continue;
          ensureGrid(map, key, "hotspots-fill");
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [theme, mapReady]);

  // Address marker and radius ring.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let marker: maplibregl.Marker | null = null;
    const ring = map.getSource("place-ring") as maplibregl.GeoJSONSource | undefined;
    if (place) {
      const el = document.createElement("div");
      el.className = "place-marker";
      marker = new maplibregl.Marker({ element: el }).setLngLat([place.lon, place.lat]).addTo(map);
      ring?.setData(circle(place.lon, place.lat, radiusKm));
      userMoveRef.current = true;
      map.flyTo({ center: [place.lon, place.lat], zoom: 11, speed: 1.4, padding: padding() });
    } else {
      ring?.setData({ type: "FeatureCollection", features: [] });
    }
    return () => {
      marker?.remove();
    };
  }, [place, radiusKm, installed]);

  useEffect(() => {
    if (!focus || !mapRef.current) return;
    userMoveRef.current = true;
    mapRef.current.flyTo({ center: [focus.lon, focus.lat], zoom: 12.5, speed: 1.4, padding: padding() });
  }, [focus]);

  useEffect(() => {
    if (!frame || !mapRef.current) return;
    userMoveRef.current = true;
    mapRef.current.fitBounds(frame.bbox, { padding: padding(), duration: 900 });
  }, [frame]);

  // Inside the scrolling page the map uses cooperative gestures; full-screen, it takes every gesture.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (fullscreen) map.cooperativeGestures.disable();
    else map.cooperativeGestures.enable();
    // The container just changed size: wait for layout, then re-frame the coverage area
    // unless the user picked a place.
    const raf = requestAnimationFrame(() => {
      map.resize();
      if (!placeRef.current && !keepViewRef.current) map.fitBounds(COVERAGE, { padding: coveragePadding(mobileRef.current), duration: 0 });
    });
    return () => cancelAnimationFrame(raf);
  }, [fullscreen, mapReady]);

  const share = async () => {
    const url = globalThis.location.href;
    try {
      if (mobileRef.current && navigator.share) {
        await navigator.share({ title: "Texas Hazard Radar", text: "This view on Texas Hazard Radar", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied("copied");
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setCopied("failed");
    }
    setTimeout(() => setCopied(""), 2200);
  };

  const resetView = () => (userMoveRef.current = true) && mapRef.current?.fitBounds(BASIN, { padding: coveragePadding(mobileRef.current), duration: 900 });
  const texasView = () => (userMoveRef.current = true) && mapRef.current?.fitBounds(TEXAS, { padding: coveragePadding(mobileRef.current), duration: 900 });

  return (
    <>
      <div ref={container} className="map" aria-label="Map of industrial hazard detections across Texas" />
      <div className="view-switch" role="group" aria-label="Map view">
        <button className="reset-view" onClick={resetView} aria-label="Zoom to the Permian Basin">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          <span>Permian</span>
        </button>
        <button className="reset-view" onClick={texasView} title="Zoom out to all of Texas">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4M17 12h4M12 3v4M12 17v4" /><circle cx="12" cy="12" r="5" /></svg>
          <span>All Texas</span>
        </button>
        <button className="reset-view" onClick={share} title="Copy a link to this exact map view">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
          <span>{copied === "copied" ? "Link copied" : copied === "failed" ? "Copy failed" : "Share view"}</span>
        </button>
        <span className="sr-only" role="status" aria-live="polite">{copied === "copied" ? "Link to this view copied" : ""}</span>
      </div>
    </>
  );
}
