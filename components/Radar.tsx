"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import Panel from "./Panel";
import Legend from "./Legend";
import Methods from "./Methods";
import SiteNav from "./SiteNav";
import Hero from "./Hero";
import HowItWorks from "./HowItWorks";
import SiteFooter from "./SiteFooter";
import About from "./About";
import Guide from "./Guide";
import SourceStrip from "./SourceStrip";
import type { LayerKey, Manifest, Place, PlumeRange, RadarData, Window } from "@/lib/types";
import { EMPTY_GRID } from "@/lib/grid";

// MapLibre needs the browser, so skip it during static rendering.
const RadarMap = dynamic(() => import("./RadarMap"), { ssr: false });

const EMPTY = { type: "FeatureCollection", features: [] } as const;

async function loadJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export default function Radar() {
  const [data, setData] = useState<RadarData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [visible, setVisible] = useState<Record<LayerKey, boolean>>({ plumes: true, flares: true, no2: true, ch4: false });
  const [window, setWindow] = useState<Window>(30);
  const [plumeRange, setPlumeRange] = useState<PlumeRange>(365);
  const [place, setPlace] = useState<Place | null>(null);
  const [focus, setFocus] = useState<{ lon: number; lat: number; id: number } | null>(null);
  const [frame, setFrame] = useState<{ bbox: [number, number, number, number]; id: number } | null>(null);
  const [methods, setMethods] = useState(false);
  const radiusKm = 5;
  const [isMobile, setIsMobile] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Full-screen map: lock page scroll, close with Escape.
  useEffect(() => {
    if (!fullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFullscreen(false);
    globalThis.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      globalThis.removeEventListener("keydown", onKey);
    };
  }, [fullscreen]);

  // On phones "open the map" means full-screen; on desktop it scrolls to the map section.
  const openMap = (e?: { preventDefault: () => void }) => {
    if (!isMobile) return;
    e?.preventDefault();
    document.getElementById("map")?.scrollIntoView({ behavior: "instant" as ScrollBehavior });
    setFullscreen(true);
  };

  useEffect(() => {
    const mq = globalThis.matchMedia("(max-width: 760px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    (async () => {
      const manifest = await loadJson<Manifest | null>("data/manifest.json", null);
      if (!manifest) {
        setLoadError("Couldn't load the data manifest.");
        return;
      }
      const [plumes, flares, no2, ch4, hotspots] = await Promise.all([
        loadJson("data/plumes.geojson", EMPTY),
        loadJson("data/flares.geojson", EMPTY),
        loadJson("data/no2.grid.json", EMPTY_GRID),
        loadJson("data/ch4.grid.json", EMPTY_GRID),
        loadJson("data/hotspots.geojson", EMPTY),
      ]);
      setData({ manifest, plumes, flares, no2, ch4, hotspots } as unknown as RadarData);
    })();
  }, []);

  return (
    <>
    <SiteNav onMethods={() => setMethods(true)} onOpenMap={openMap} />
    <Hero data={data} onOpenMap={openMap} />
    <SourceStrip />
    <About />
    <Guide />
    <main className={`app ${fullscreen ? "fs" : ""} ${isMobile && !fullscreen ? "preview" : ""}`} id="map" aria-label="Interactive map">
      <RadarMap data={data} visible={visible} window={window} plumeRange={plumeRange} place={place} focus={focus} frame={frame} radiusKm={radiusKm} isMobile={isMobile} fullscreen={fullscreen} />
      <Panel
        data={data}
        loadError={loadError}
        visible={visible}
        setVisible={setVisible}
        window={window}
        setWindow={setWindow}
        plumeRange={plumeRange}
        setPlumeRange={setPlumeRange}
        place={place}
        setPlace={setPlace}
        onFocus={(lon, lat) => setFocus({ lon, lat, id: Date.now() })}
        onFrame={(bbox) => setFrame({ bbox, id: Date.now() })}
        onMethods={() => setMethods(true)}
        radiusKm={radiusKm}
        isMobile={isMobile}
      />
      <Legend data={data} visible={visible} isMobile={isMobile} />
      {fullscreen ? (
        <button className="fs-close" onClick={() => setFullscreen(false)}>
          <span aria-hidden="true">←</span> Back to page
        </button>
      ) : (
        <button className="fs-open" onClick={() => setFullscreen(true)} aria-label="Open the map full screen">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          <span className="fs-open-text">Full screen</span>
        </button>
      )}
      {isMobile && !fullscreen && (
        <div className="preview-cta">
          <p>Search your address, switch layers and tap any dot for details.</p>
          <button className="btn btn-ink" onClick={() => setFullscreen(true)}>
            Explore the live map <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </main>
    <HowItWorks onMethods={() => setMethods(true)} />
    <SiteFooter manifest={data?.manifest ?? null} onMethods={() => setMethods(true)} />
    {methods && <Methods manifest={data?.manifest ?? null} onClose={() => setMethods(false)} />}
    </>
  );
}
