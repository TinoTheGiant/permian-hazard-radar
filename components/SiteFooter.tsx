import { fmtRelative } from "@/lib/geo";
import type { LayerKey, Manifest } from "@/lib/types";

const FILES: { key: LayerKey | "hotspots"; label: string; file: string; fmt: string }[] = [
  { key: "plumes", label: "Methane plumes", file: "plumes.geojson", fmt: "GeoJSON" },
  { key: "flares", label: "Flare sites", file: "flares.geojson", fmt: "GeoJSON" },
  { key: "hotspots", label: "Hotspots", file: "hotspots.geojson", fmt: "GeoJSON" },
  { key: "no2", label: "NO₂ grid", file: "no2.grid.json", fmt: "Grid JSON" },
  { key: "ch4", label: "Methane grid", file: "ch4.grid.json", fmt: "Grid JSON" },
  { key: "quakes", label: "Earthquakes", file: "quakes.geojson", fmt: "GeoJSON" },
  { key: "disposal", label: "Disposal wells", file: "disposal.json", fmt: "JSON" },
];

export default function SiteFooter({ manifest }: { manifest: Manifest | null; onMethods?: () => void }) {
  return (
    <footer className="site-footer" id="data">
      <div className="section-inner footer-grid">
        <div className="footer-brand">
          <a className="brand brand-light" href="#top">
            <span className="brand-mark" aria-hidden="true">
              <span />
            </span>
            <span className="brand-name">
              Texas <b>Hazard Radar</b>
            </span>
          </a>
          <p>A civic map of the industrial hazards you can&apos;t see, built from public satellite data.</p>
          <p className="footer-mono">Updated {fmtRelative(manifest?.generated_at)} · refreshed daily</p>
        </div>

        <div>
          <h4>Data sources</h4>
          <ul>
            {manifest
              ? Object.entries(manifest.layers)
                  .filter(([, l], i, all) => all.findIndex(([, o]) => o.credit === l.credit) === i)
                  .map(([key, l]) => (
                  <li key={key}>
                    <a href={l.url} target="_blank" rel="noreferrer">
                      {l.credit}
                    </a>
                  </li>
                ))
              : null}
            <li>
              <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
                OpenFreeMap / OpenStreetMap
              </a>
            </li>
          </ul>
        </div>

        <div>
          <h4>Download the data</h4>
          <ul>
            {FILES.map((f) => {
              const meta = manifest?.layers[f.key];
              const ready = meta && meta.status !== "pending";
              return (
                <li key={f.key}>
                  {ready ? (
                    <a href={`data/${f.file}`} download>
                      {f.label} <span className="footer-mono">{f.fmt} ↓</span>
                    </a>
                  ) : (
                    <span className="footer-dim">{f.label} · coming soon</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <h4>Project</h4>
          <ul>
            <li>
              <a href="#map">Explore the map</a>
            </li>
            <li>
              <a href="#how">How it works</a>
            </li>
            <li>
              <a href="#about">About</a>
            </li>
            <li>
              <a href="/methods">Methods &amp; limits</a>
            </li>
          </ul>
        </div>
      </div>
      <div className="section-inner footer-base">
        <span>Detections are not findings of wrongdoing by any operator.</span>
        <span>
          Designed and built by{" "}
          <a href="https://github.com/TinoTheGiant" target="_blank" rel="noopener noreferrer">
            Tino
          </a>{" "}
          · {new Date().getFullYear()}
        </span>
      </div>
    </footer>
  );
}
