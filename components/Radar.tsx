"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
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
import Trends, { type TrendsData } from "./Trends";
import QuakeStory from "./QuakeStory";
import Film from "./Film";
import OperatorBoard from "./OperatorBoard";
import type { LayerKey, Manifest, Place, PlumeRange, RadarData, Window } from "@/lib/types";
import { EMPTY_GRID } from "@/lib/grid";
import { buildShare, parseShare, type View } from "@/lib/share";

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
  const [trends, setTrends] = useState<TrendsData | null>(null);
  const [visible, setVisible] = useState<Record<LayerKey, boolean>>({ plumes: true, flares: true, no2: true, ch4: false, quakes: false, disposal: false });
  const [window, setWindow] = useState<Window>(30);
  const [plumeRange, setPlumeRange] = useState<PlumeRange>(365);
  const [place, setPlace] = useState<Place | null>(null);
  const [focus, setFocus] = useState<{ lon: number; lat: number; id: number } | null>(null);
  const [frame, setFrame] = useState<{ bbox: [number, number, number, number]; id: number } | null>(null);
  const [methods, setMethods] = useState(false);
  const radiusKm = 5;
  const [isMobile, setIsMobile] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [view, setView] = useState<View | null>(null);
  // The map sits below the fold: load MapLibre only when its section comes near the viewport.
  const [mapWanted, setMapWanted] = useState(false);
  useEffect(() => {
    const el = document.getElementById("map");
    if (!el || mapWanted) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setMapWanted(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [mapWanted]);
  useEffect(() => {
    if (fullscreen) setMapWanted(true);
  }, [fullscreen]);
  // A view from a shared link, read once before the map is created.
  const [initialView, setInitialView] = useState<View | null | undefined>(undefined);
  // Only write the address bar once the visitor has changed something (or arrived via a link).
  const touched = useRef(false);
  const touch = () => (touched.current = true);

  // Restore a shared link: ?v=lon,lat,zoom&l=layers&f=flare window&p=plume range&at=lon,lat&name=place
  useEffect(() => {
    const s = parseShare(globalThis.location.search);
    if (s.layers) setVisible(s.layers);
    if (s.window) setWindow(s.window);
    if (s.plumeRange !== null) setPlumeRange(s.plumeRange);
    if (s.place) setPlace(s.place);
    setInitialView(s.view);
    if (s.view || s.place) {
      setMapWanted(true);
      document.getElementById("map")?.scrollIntoView({ behavior: "instant" as ScrollBehavior });
      if (globalThis.matchMedia("(max-width: 760px)").matches) setFullscreen(true);
    }
  }, []);

  // Keep the address bar in step with the map so any view can be shared or bookmarked.
  useEffect(() => {
    if (initialView === undefined) return;
    const t = setTimeout(() => {
      const qs = buildShare({ view, layers: visible, window, plumeRange, place });
      if (!touched.current && !globalThis.location.search) return;
      globalThis.history.replaceState(null, "", qs + globalThis.location.hash);
    }, 400);
    return () => clearTimeout(t);
  }, [view, visible, window, plumeRange, place, initialView]);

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
      setTrends(await loadJson<TrendsData | null>("data/trends.json", null));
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
      {initialView !== undefined && mapWanted && <RadarMap initialView={initialView} onView={(v, byUser) => { if (byUser) touch(); setView(v); }} data={data} visible={visible} window={window} plumeRange={plumeRange} place={place} focus={focus} frame={frame} radiusKm={radiusKm} isMobile={isMobile} fullscreen={fullscreen} />}
      <Panel
        data={data}
        loadError={loadError}
        visible={visible}
        setVisible={(v) => { touch(); setVisible(v); }}
        window={window}
        setWindow={(w) => { touch(); setWindow(w); }}
        plumeRange={plumeRange}
        setPlumeRange={(r) => { touch(); setPlumeRange(r); }}
        place={place}
        setPlace={(p) => { touch(); setPlace(p); }}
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
    <Trends data={trends} />
    <OperatorBoard data={data} />
    <QuakeStory manifest={data?.manifest ?? null} />
    <Film />
    <HowItWorks onMethods={() => setMethods(true)} />
    <SiteFooter manifest={data?.manifest ?? null} onMethods={() => setMethods(true)} />
    {methods && <Methods manifest={data?.manifest ?? null} onClose={() => setMethods(false)} />}
    </>
  );
}
