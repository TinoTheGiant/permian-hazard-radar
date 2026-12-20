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
import SourceStrip from "./SourceStrip";
import type { LayerKey, Manifest, Place, PlumeRange, RadarData, Window } from "@/lib/types";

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
  const [methods, setMethods] = useState(false);
  const radiusKm = 5;
  const [isMobile, setIsMobile] = useState(false);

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
      const [plumes, flares, no2, ch4] = await Promise.all([
        loadJson("data/plumes.geojson", EMPTY),
        loadJson("data/flares.geojson", EMPTY),
        loadJson("data/no2.geojson", EMPTY),
        loadJson("data/ch4.geojson", EMPTY),
      ]);
      setData({ manifest, plumes, flares, no2, ch4 } as unknown as RadarData);
    })();
  }, []);

  return (
    <>
    <SiteNav onMethods={() => setMethods(true)} />
    <Hero data={data} />
    <SourceStrip />
    <About />
    <main className="app" id="map" aria-label="Interactive map">
      <RadarMap data={data} visible={visible} window={window} plumeRange={plumeRange} place={place} focus={focus} radiusKm={radiusKm} isMobile={isMobile} />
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
        onMethods={() => setMethods(true)}
        radiusKm={radiusKm}
        isMobile={isMobile}
      />
      <Legend data={data} visible={visible} isMobile={isMobile} />
    </main>
    <HowItWorks onMethods={() => setMethods(true)} />
    <SiteFooter manifest={data?.manifest ?? null} onMethods={() => setMethods(true)} />
    {methods && <Methods manifest={data?.manifest ?? null} onClose={() => setMethods(false)} />}
    </>
  );
}
