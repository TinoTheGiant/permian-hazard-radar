"use client";

import type { Manifest } from "@/lib/types";
import { fmtRelative } from "@/lib/geo";

export default function Methods({ manifest, onClose }: { manifest: Manifest | null; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <article className="modal" role="dialog" aria-modal="true" aria-labelledby="methods-title" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        <p className="kicker">How this works</p>
        <h2 id="methods-title">Seeing what the air is carrying</h2>
        <p>
          Texas produces more oil and gas than any other state, and the Permian Basin around Midland and Odessa is the
          busiest oil field in the country. Much of what leaves wells, pipelines and plants never shows up in a smokestack
          you can see: methane leaks are invisible, flares burn off gas at night, and nitrogen dioxide from engines and
          flares drifts over towns. Satellites can see all three. This map puts their public data for the whole state in
          one place.
        </p>

        <h3>The layers</h3>
        <dl className="methods-list">
          <dt><span className="swatch swatch-plume" /> Methane plumes</dt>
          <dd>
            Individual plumes detected by Carbon Mapper with imaging spectrometers on the Tanager-1 satellite, NASA&apos;s
            EMIT instrument on the ISS, and research aircraft. Each comes with an estimated emission rate in kilograms per
            hour. These instruments see sites a few dozen metres across, but only when they happen to pass overhead.
          </dd>
          <dt><span className="swatch swatch-flare" /> Flares</dt>
          <dd>
            Hot spots seen at night by the VIIRS sensors on three NOAA/NASA satellites, from NASA FIRMS. Detections within
            500 m are grouped into one site, and each site shows on how many nights it burned. Flaring burns off gas that
            can&apos;t be sold or piped, and releases CO₂, NO₂ and unburned methane. Outside the oil fields, night-time
            hot spots can also be refineries, chemical plants or wildfires.
          </dd>
          <dt><span className="swatch swatch-no2" /> NO₂</dt>
          <dd>
            Tropospheric nitrogen dioxide from the TROPOMI instrument on Sentinel-5P, averaged over 30 days on a ~2.5 km
            grid across all of Texas. NO₂ irritates lungs and helps form ozone.
          </dd>
          <dt><span className="swatch swatch-ch4" /> Regional methane</dt>
          <dd>
            Column-average methane from TROPOMI, averaged over 60 days on a ~5 km grid across
            all of Texas. It shows where methane builds up over a region, not which
            site it came from.
          </dd>
          <dt><span className="swatch swatch-hot" /> Hotspots</dt>
          <dd>
            Plumes from the last 12 months and flare sites active in the last 90 days are counted on a 0.25° grid (about
            25 km). Busy neighbouring cells are joined into regions, and the busiest regions become hotspots, named after
            the oil field or industrial area they sit in. A hotspot shows where satellites keep seeing activity. It also
            reflects where instruments look most often, so a quiet area is not proof of clean air.
          </dd>
          <dt>Nearby operators</dt>
          <dd>
            Each plume and flare lists the operators of active wells within 500 m (plumes) or 750 m (flares). Texas well
            locations come from the Railroad Commission&apos;s GIS layer, joined by API number to its monthly wellbore file
            for the current operator. New Mexico wells come from the Oil Conservation Division. Plugged, dry and cancelled
            wells are left out. Pipelines, compressor stations and processing plants are not included, so a nearby operator
            is context for a question, not the answer.
          </dd>
        </dl>

        <h3>What this map can&apos;t tell you</h3>
        <ul>
          <li>A dot means something was <em>detected near</em> that spot. It is not a finding that any company broke a rule.</li>
          <li>Satellites miss things: clouds, bright desert ground and gaps between overpasses all hide emissions.</li>
          <li>Column measurements describe the whole atmosphere above a point, not the air at street level.</li>
          <li>No plume nearby does not mean no plume happened; it may mean no instrument looked that day.</li>
        </ul>

        <p><a className="link" href="/methods">Read the full methods and limits page →</a></p>

        <h3>Sources and freshness</h3>
        <ul className="sources">
          {manifest &&
            Object.entries(manifest.layers).map(([key, l]) => (
              <li key={key}>
                <a href={l.url} target="_blank" rel="noreferrer">{l.credit}</a>
                <span className={`pill pill-${l.status}`}>{l.status === "ok" ? `updated ${fmtRelative(l.updated_at)}` : l.status}</span>
              </li>
            ))}
        </ul>
        <p className="fine">
          Data refreshes daily through an automated pipeline. Basemap: OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors. Geocoding by
          Photon / OpenStreetMap.
        </p>
      </article>
    </div>
  );
}
