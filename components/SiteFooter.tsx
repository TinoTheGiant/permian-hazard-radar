import { fmtRelative } from "@/lib/geo";
import type { LayerKey, Manifest } from "@/lib/types";

const FILES: { key: LayerKey; label: string }[] = [
  { key: "plumes", label: "Methane plumes" },
  { key: "flares", label: "Flare sites" },
  { key: "no2", label: "NO₂ grid" },
  { key: "ch4", label: "Methane grid" },
];

export default function SiteFooter({ manifest, onMethods }: { manifest: Manifest | null; onMethods: () => void }) {
  return (
    <footer className="site-footer" id="data">
      <div className="section-inner footer-grid">
        <div className="footer-brand">
          <a className="brand brand-light" href="#top">
            <span className="brand-mark" aria-hidden="true">
              <span />
            </span>
            <span className="brand-name">
              Permian <b>Hazard Radar</b>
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
              const ready = manifest?.layers[f.key] && manifest.layers[f.key].status !== "pending";
              return (
                <li key={f.key}>
                  {ready ? (
                    <a href={`data/${f.key}.geojson`} download>
                      {f.label} <span className="footer-mono">GeoJSON ↓</span>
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
              <button onClick={onMethods}>Methods &amp; limits</button>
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
