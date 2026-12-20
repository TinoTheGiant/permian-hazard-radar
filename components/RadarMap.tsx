"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl";
import { circle, cutoffTs } from "@/lib/geo";
import type { FlareProps, LayerKey, Place, PlumeProps, PlumeRange, RadarData, Window } from "@/lib/types";

// OpenFreeMap: free, no API key. (CARTO's CDN now returns "API KEY REQUIRED"
// watermarked tiles to keyless requests, with HTTP 200, so it fails silently.)
const BASEMAP = "https://tiles.openfreemap.org/styles/positron";

// Used if the basemap can't load, so the data still shows on a plain canvas.
const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#ece9e3" } }],
};

const CENTER: [number, number] = [-102.25, 31.92];

const DEFAULT_RANGE = {
  no2: { p5: 15, p95: 70 },
  ch4: { p5: 1880, p95: 1960 },
};

interface Props {
  data: RadarData | null;
  visible: Record<LayerKey, boolean>;
  window: Window;
  plumeRange: PlumeRange;
  place: Place | null;
  focus: { lon: number; lat: number; id: number } | null;
  radiusKm: number;
  isMobile: boolean;
}

function rampFor(key: "no2" | "ch4", data: RadarData): ExpressionSpecification {
  const meta = data.manifest.layers[key];
  const lo = meta?.p5 ?? DEFAULT_RANGE[key].p5;
  let hi = meta?.p95 ?? DEFAULT_RANGE[key].p95;
  if (hi <= lo) hi = lo + 1;
  const mid = (lo + hi) / 2;
  const colors =
    key === "no2"
      ? ["rgba(14,124,123,0)", "rgba(14,124,123,0.22)", "rgba(14,124,123,0.45)", "rgba(6,78,77,0.68)"]
      : ["rgba(162,28,175,0)", "rgba(162,28,175,0.2)", "rgba(162,28,175,0.42)", "rgba(91,10,99,0.62)"];
  return [
    "interpolate",
    ["linear"],
    ["get", "v"],
    lo, colors[0],
    lo + (mid - lo) * 0.5, colors[1],
    mid + (hi - mid) * 0.5, colors[2],
    hi, colors[3],
  ];
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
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
    <div class="pop-note">A detection near this spot, not a finding about any operator.<br/>Source: Carbon Mapper</div>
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
    <div class="pop-note">In the Permian, persistent night hot spots are almost always gas flares.<br/>Source: NASA FIRMS, VIIRS</div>
  </div>`;
}

export default function RadarMap({ data, visible, window, plumeRange, place, focus, radiusKm, isMobile }: Props) {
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
  const windowRef = useRef(window);
  windowRef.current = window;

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    let cancelled = false;
    let map: maplibregl.Map | null = null;

    (async () => {
      let style: StyleSpecification | string = FALLBACK_STYLE;
      try {
        const res = await fetch(BASEMAP);
        if (res.ok) style = (await res.json()) as StyleSpecification;
      } catch {
        /* keep the fallback */
      }
      if (cancelled || !container.current) return;
      maplibregl.setWorkerUrl(new URL("maplibre-gl-worker.mjs", document.baseURI).href);
      map = new maplibregl.Map({
        container: container.current,
        style,
        center: CENTER,
        zoom: 7.6,
        minZoom: 5,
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
      map.on("load", () => {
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

  // Add sources and layers once both the map and the data are ready.
  useEffect(() => {
    const map = mapRef.current;
    if (!data || !mapReady || !map) return;

    const install = (map: maplibregl.Map) => {
      if (map.getSource("plumes")) return;
      const firstLabel = map.getStyle().layers?.find((l: { type: string; id: string }) => l.type === "symbol")?.id;

      map.addSource("no2", { type: "geojson", data: data.no2 });
      map.addSource("ch4", { type: "geojson", data: data.ch4 });
      map.addSource("flares", { type: "geojson", data: data.flares });
      map.addSource("plumes", { type: "geojson", data: data.plumes });
      map.addSource("place-ring", { type: "geojson", data: { type: "FeatureCollection", features: [] } });

      map.addLayer({ id: "no2", type: "fill", source: "no2", paint: { "fill-color": rampFor("no2", data), "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.9, 10, 0.55, 13, 0.3] } }, firstLabel);
      map.addLayer({ id: "ch4", type: "fill", source: "ch4", paint: { "fill-color": rampFor("ch4", data), "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.9, 10, 0.55, 13, 0.3] } }, firstLabel);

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
          "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "emission"], 200], 100, 8, 500, 14, 2000, 24, 10000, 40],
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
          "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "emission"], 200], 100, 3, 500, 5, 2000, 8, 10000, 13],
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
      for (const id of ["plumes", "flares"]) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }
    };

    install(map);
    setInstalled(true);
  }, [data, mapReady]);

  // Keep visibility and time filters in sync with the controls.
  useEffect(() => {
    const map = mapRef.current;
    if (!installed || !map || !map.getLayer("plumes")) return;
    const show = (id: string, on: boolean) => map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    show("no2", visible.no2);
    show("ch4", visible.ch4);
    show("flares", visible.flares);
    show("flares-glow", visible.flares);
    show("plumes", visible.plumes);
    show("plumes-halo", visible.plumes);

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
    mapRef.current.flyTo({ center: [focus.lon, focus.lat], zoom: 12.5, speed: 1.4, padding: padding() });
  }, [focus]);

  return <div ref={container} className="map" aria-label="Map of industrial hazard detections around Midland and Odessa" />;
}
