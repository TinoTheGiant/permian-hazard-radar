"use client";

import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/types";

// Photon is a free OpenStreetMap geocoder, limited to Texas and biased to the middle of the state.
const PHOTON = "https://photon.komoot.io/api/";
const BIAS = { lon: -99.3, lat: 31.2 };
const BBOX = "-106.7,25.8,-93.5,36.6";

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; street?: string; housenumber?: string; city?: string; county?: string; state?: string };
}

function label(p: PhotonFeature["properties"]): string {
  const first = [p.housenumber, p.street].filter(Boolean).join(" ") || p.name || "";
  const second = p.city || p.county || "";
  return [first, second].filter(Boolean).join(", ") || "Unnamed place";
}

const PRESETS: Place[] = [
  { name: "Downtown Midland", lon: -102.0779, lat: 31.9973 },
  { name: "Pasadena (Houston)", lon: -95.2091, lat: 29.6911 },
  { name: "Karnes City", lon: -97.9006, lat: 28.885 },
  { name: "Port Arthur", lon: -93.9399, lat: 29.885 },
];

export default function AddressSearch({ onSelect, onFocus }: { onSelect: (p: Place | null) => void; onFocus?: () => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const picked = useRef<string | null>(null); // don't search again for a name we just picked

  useEffect(() => {
    if (picked.current === q) return;
    if (q.trim().length < 3) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setBusy(true);
      setError(null);
      try {
        const url = `${PHOTON}?q=${encodeURIComponent(q)}&limit=6&lon=${BIAS.lon}&lat=${BIAS.lat}&bbox=${BBOX}&lang=en`;
        const res = await fetch(url, { signal: ctrl.current.signal });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as { features: PhotonFeature[] };
        setResults(
          json.features.map((f) => ({
            name: label(f.properties),
            lon: f.geometry.coordinates[0],
            lat: f.geometry.coordinates[1],
          })),
        );
        setOpen(true);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError("Search is unavailable right now. Try a town below.");
      } finally {
        setBusy(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (p: Place) => {
    picked.current = p.name;
    setError(null);
    setQ(p.name);
    setOpen(false);
    onSelect(p);
  };

  return (
    <div className="search">
      <label htmlFor="addr" className="sr-only">Search an address</label>
      <div className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          id="addr"
          value={q}
          placeholder="Check an address, school or town"
          enterKeyHint="search"
          inputMode="search"
          autoComplete="off"
          onChange={(e) => { picked.current = null; setQ(e.target.value); }}
          onFocus={() => { onFocus?.(); if (results.length) setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results[0]) pick(results[0]);
            if (e.key === "Escape") setOpen(false);
          }}
        />
        {busy && <span className="spinner" aria-label="Searching" />}
        {q && !busy && (
          <button className="clear" aria-label="Clear" onClick={() => { setQ(""); setResults([]); onSelect(null); }}>×</button>
        )}
      </div>
      {open && results.length > 0 && (
        <ul className="search-results" role="listbox">
          {results.map((r) => (
            <li key={`${r.lon},${r.lat},${r.name}`}>
              <button onClick={() => pick(r)}>{r.name}</button>
            </li>
          ))}
        </ul>
      )}
      {error && <div className="search-error">{error}</div>}
      <div className="presets">
        {PRESETS.map((p) => (
          <button key={p.name} onClick={() => pick(p)}>{p.name}</button>
        ))}
      </div>
    </div>
  );
}
