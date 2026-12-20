# Permian Hazard Radar

**The invisible side of the oil patch.** A public map of methane leaks, gas flares and nitrogen dioxide over
Midland–Odessa, Texas, built only from free satellite data and refreshed every day.

Type in an address, a school or a town and see what was detected within 5 km: active flare sites, methane plumes and
how the local NO₂ compares with the rest of the basin.

## What's on the map

| Layer | Source | Resolution | Refresh |
|---|---|---|---|
| Methane plumes | [Carbon Mapper](https://data.carbonmapper.org): Tanager-1, EMIT, aircraft | single sites (~30–60 m) | when an instrument passes over |
| Gas flares | [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov) VIIRS night-time detections, clustered into sites | ~375 m | nightly |
| NO₂ | Sentinel-5P TROPOMI, 30-day mean, via Google Earth Engine | ~2.5 km grid | daily |
| Regional methane | Sentinel-5P TROPOMI, 60-day mean, via Google Earth Engine | ~5 km grid | daily |

A dot means something was **detected near** that spot. It is not a finding about any operator. The site's
"How this works" panel explains the limits of each instrument.

## How it works

```
GitHub Actions (daily cron)
  └─ pipeline/  Python: fetch → clean → cluster → grid
       ├─ Carbon Mapper REST catalog   → public/data/plumes.geojson
       ├─ NASA FIRMS area API          → data/cache/ (90-day history) → public/data/flares.geojson
       ├─ Earth Engine (TROPOMI NO₂)   → public/data/no2.geojson
       ├─ Earth Engine (TROPOMI CH₄)   → public/data/ch4.geojson
       └─ manifest.json (status, freshness, colour-scale percentiles)
  └─ commits the data → Vercel/Netlify redeploys

Next.js static export + MapLibre GL  ← reads the GeoJSON files, no backend
```

Some details:

- **Flare sites.** VIIRS hot spots jitter by about a pixel between overpasses. The pipeline groups night-time
  detections within 500 m using single-linkage clustering (a spatial grid plus union-find, so it stays close to
  O(n)) and counts distinct nights per site for 7-, 30- and 90-day windows.
- **TROPOMI grids.** Daily orbits are averaged to fill cloud gaps, resampled to a regular grid in Earth Engine and
  exported as small square polygons. The colour scale stretches between the region's 5th and 95th percentiles so
  local contrast shows up.
- **Failure isolation.** Each layer refreshes on its own. If a source is down, the previous file stays and the
  manifest marks the layer "stale" instead of blanking the map.

## Run it locally

```bash
npm install
npm run dev            # http://localhost:3000
```

The pipeline:

```bash
cd pipeline
pip install -r requirements.txt pytest
python -m pytest -q    # unit tests, no network
export FIRMS_MAP_KEY=...            # flares
export EE_SERVICE_ACCOUNT_JSON="$(cat key.json)" EE_PROJECT=...   # TROPOMI layers
python -m radar.run    # or: python -m radar.run --only plumes
```

Carbon Mapper plumes need no key.

## Set up the daily refresh

Add these as repository secrets (Settings → Secrets and variables → Actions):

| Secret | How to get it |
|---|---|
| `FIRMS_MAP_KEY` | Free, instant: <https://firms.modaps.eosdis.nasa.gov/api/map_key/> |
| `EE_PROJECT` | A Google Cloud project registered for non-commercial Earth Engine use: <https://code.earthengine.google.com/register> |
| `EE_SERVICE_ACCOUNT_JSON` | In that project, create a service account, give it the *Earth Engine Resource Viewer* and *Service Usage Consumer* roles, create a JSON key and paste the whole file |

Then run **Actions → Refresh data → Run workflow** once. After that it runs every morning.

## Deploy

**Vercel:** import the repo; the defaults work (framework Next.js, output is a static export).
**Netlify:** import the repo; `netlify.toml` already sets `npm run build` and publishes `out/`.

## Ideas for later

- Match detections to nearby wells and operators using Texas Railroad Commission data, with confidence scores
- Alerts: "a flare started within 2 km of this school"
- An induced-earthquake tab: TexNet events next to wastewater injection volumes
- Hourly NO₂ from NASA's TEMPO satellite

## Credits

Carbon Mapper; NASA FIRMS and NOAA VIIRS; Copernicus Sentinel-5P (ESA/EU) via Google Earth Engine; basemap
OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors; geocoding by Photon.
