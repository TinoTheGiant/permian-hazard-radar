import type { Metadata } from "next";
import ThemeToggle from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Methods and limits · Texas Hazard Radar",
  description:
    "What each satellite behind Texas Hazard Radar can and can't see, how the map is built, and why a detection near a well is not proof of where it came from.",
};

const INSTRUMENTS = [
  {
    layer: "Methane plumes",
    swatch: "swatch-plume",
    who: "Carbon Mapper: Tanager-1 satellite, NASA EMIT on the ISS, research aircraft",
    sees: "Individual methane plumes, with an estimated emission rate in kg/h",
    res: "About 30 m (Tanager-1), 60 m (EMIT), a few metres (aircraft)",
    when: "Only when an instrument passes over a site with clear skies. Targeted, not continuous.",
    misses: "Leaks smaller than roughly 100 kg/h, anything under cloud, and every day nobody looked. Bright or dark ground and low wind make detection harder.",
  },
  {
    layer: "Flares",
    swatch: "swatch-flare",
    who: "NASA FIRMS, VIIRS sensors on Suomi NPP, NOAA-20 and NOAA-21",
    sees: "Hot spots at night. In oil fields these are almost always gas flares.",
    res: "375 m pixels. Detections within 500 m are grouped into one site.",
    when: "Several passes a night across the three satellites",
    misses: "Small or intermittent flares, flares under thick cloud, and anything that burns only by day. It can't tell a flare from a refinery, a plant or a grass fire.",
  },
  {
    layer: "Nitrogen dioxide (NO₂)",
    swatch: "swatch-no2",
    who: "TROPOMI on Copernicus Sentinel-5P, via Google Earth Engine",
    sees: "NO₂ in the lower atmosphere, from engines, flares, power plants and traffic",
    res: "Native pixels about 5.5 × 3.5 km, averaged over 30 days onto a 2.5 km grid",
    when: "Once a day, around 1:30 pm local time",
    misses: "Street-level air, night-time pollution, and short spikes. The 2.5 km grid is an average of overlapping pixels, not sharper eyesight.",
  },
  {
    layer: "Regional methane",
    swatch: "swatch-ch4",
    who: "TROPOMI on Copernicus Sentinel-5P, via Google Earth Engine",
    sees: "Methane averaged through the whole air column",
    res: "Native pixels about 5.5 × 7 km, averaged over 60 days onto a 5 km grid",
    when: "Once a day, but many days are lost to cloud",
    misses: "Which site the methane came from. Retrievals drop out over cloud, water and very bright or dark ground, so some cells average only a few days.",
  },
  {
    layer: "Earthquakes",
    swatch: "swatch-quake",
    who: "USGS earthquake catalogue (ComCat), which includes TexNet, the Texas seismic network run by UT Austin's Bureau of Economic Geology",
    sees: "Earthquakes of magnitude 2 and up since 2017, with time, depth and location",
    res: "Locations good to roughly 1 to 5 km, depending on how many stations heard the quake",
    when: "Continuous; the map refreshes daily",
    misses: "Quakes under magnitude 2, and the cause. A quake near a disposal well is context: studies tie many West Texas quakes to deep wastewater disposal, but a map can't pin one quake on one well.",
  },
  {
    layer: "Disposal wells",
    swatch: "swatch-disposal",
    who: "Texas Railroad Commission well map",
    sees: "Every well whose map symbol is an injection or disposal type: wastewater disposal and injection for oil recovery",
    res: "Well surface locations as mapped by the RRC",
    when: "Refreshed weekly; the well list changes slowly",
    misses: "How much each well injects, how deep, and whether it's active this month. New Mexico wells are not included.",
  },
];

const PIPELINE = [
  ["Fetch", "Every morning a GitHub Actions job downloads plumes from Carbon Mapper, night-time detections from NASA FIRMS, and 30 or 60 day TROPOMI averages from Earth Engine."],
  ["Clean", "Plumes outside Texas and the Permian box are dropped. Night detections are clustered into flare sites and counted by night over 7, 30 and 90 days."],
  ["Grid", "TROPOMI averages are sampled across the state, masked to Texas, and packed into small 16-bit grids that the browser paints into an image."],
  ["Match", "Each plume and flare is compared with active well locations from the Texas Railroad Commission and New Mexico's Oil Conservation Division."],
  ["Find hotspots", "Plumes and active flares are counted on a 25 km grid. Busy neighbouring cells are joined, and the busiest regions are named and ranked."],
  ["Publish", "Everything is written as static files with a manifest of sources and timestamps. Vercel redeploys the site when the job commits new data."],
];

export default function MethodsPage() {
  return (
    <>
      <nav className="site-nav scrolled" aria-label="Main">
        <a className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <span className="brand-name">
            Texas <b>Hazard Radar</b>
          </span>
        </a>
        <ul className="nav-links">
          <li><a href="#instruments">Instruments</a></li>
          <li><a href="#pipeline">How it&apos;s built</a></li>
          <li><a href="#near">Near ≠ caused by</a></li>
          <li><a href="#limits">Limits</a></li>
        </ul>
        <ThemeToggle />
        <a className="btn btn-ink btn-sm" href="/#map">
          Back to the map <span aria-hidden="true">→</span>
        </a>
      </nav>

      <main className="methods-page" id="top">
        <header className="section-inner mp-hero">
          <p className="kicker">Methods and limits</p>
          <h1>What the satellites can see, and what they can&apos;t.</h1>
          <p className="mp-lede">
            Texas Hazard Radar puts public satellite data about methane leaks, gas flares and nitrogen dioxide on one
            map. This page explains where each layer comes from, how it is processed, and the ways it can mislead. A
            map like this is useful for asking questions. It is not evidence that any company broke a rule.
          </p>
        </header>

        <section className="section-inner mp-section" id="instruments" aria-labelledby="h-instruments">
          <h2 id="h-instruments">The instruments</h2>
          <div className="mp-cards">
            {INSTRUMENTS.map((i) => (
              <article className="mp-card" key={i.layer}>
                <h3><span className={`swatch ${i.swatch}`} aria-hidden="true" /> {i.layer}</h3>
                <p className="mp-who">{i.who}</p>
                <dl>
                  <dt>Sees</dt><dd>{i.sees}</dd>
                  <dt>Detail</dt><dd>{i.res}</dd>
                  <dt>How often</dt><dd>{i.when}</dd>
                  <dt>Misses</dt><dd>{i.misses}</dd>
                </dl>
              </article>
            ))}
          </div>
        </section>

        <section className="section-inner mp-section" id="pipeline" aria-labelledby="h-pipeline">
          <h2 id="h-pipeline">How the map is built</h2>
          <ol className="mp-steps">
            {PIPELINE.map(([t, d], n) => (
              <li key={t}>
                <span className="mp-step-n">{String(n + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="section-inner mp-section mp-split" id="near" aria-labelledby="h-near">
          <div>
            <h2 id="h-near">Why &ldquo;near&rdquo; doesn&apos;t mean &ldquo;caused by&rdquo;</h2>
            <p>
              Every plume and flare popup lists the operators of active wells within 500 m (plumes) or 750 m (flares).
              That list is context, not attribution, for four reasons:
            </p>
          </div>
          <ul className="mp-reasons">
            <li>
              <b>Wells aren&apos;t the only source.</b> Pipelines, compressor stations, tank batteries and gas plants leak
              and flare too, and they aren&apos;t in the well data.
            </li>
            <li>
              <b>Locations are approximate.</b> A plume&apos;s point is where the instrument saw the most methane, which
              can be downwind of the real source. A 375 m flare pixel can cover several pads.
            </li>
            <li>
              <b>Busy fields are crowded.</b> In the Delaware Basin a 500 m circle can hold wells from several operators,
              so the list says who works nearby, not who leaked.
            </li>
            <li>
              <b>Operator records lag.</b> Wells change hands. The map uses the Railroad Commission&apos;s latest monthly
              file, which can trail a sale by weeks.
            </li>
          </ul>
          <aside className="mp-example">
            <p className="kicker">Example</p>
            <p>
              A plume detected 300 m from a pad shows that pad&apos;s operator in the popup. If a pipeline compressor sits
              200 m the other way, the compressor may be the real source, and it won&apos;t appear in the list at all.
            </p>
          </aside>
        </section>

        <section className="section-inner mp-section" id="limits" aria-labelledby="h-limits">
          <h2 id="h-limits">Known limits and biases</h2>
          <div className="mp-limits">
            <div>
              <h3>Absence isn&apos;t evidence</h3>
              <p>No plume near you may just mean no instrument looked that day. Plume coverage is targeted at oil fields, so quiet areas are less observed.</p>
            </div>
            <div>
              <h3>Hotspots follow the instruments</h3>
              <p>A hotspot is where detections cluster. That partly reflects real activity and partly where Carbon Mapper chose to look most often.</p>
            </div>
            <div>
              <h3>Columns, not breathing air</h3>
              <p>TROPOMI measures the whole air column above a point. It shows regional patterns, not the air at a playground at 8 am.</p>
            </div>
            <div>
              <h3>Quakes near wells</h3>
              <p>Disposal wells are everywhere in the Permian, so almost any quake there has wells nearby. The map shows the overlap; it can&apos;t say which well, if any, caused a given quake.</p>
            </div>
            <div>
              <h3>Clouds and ground</h3>
              <p>Clouds, bright desert soil, water and dark surfaces all reduce what the satellites can retrieve, so some areas and seasons have fewer data.</p>
            </div>
            <div>
              <h3>Daytime snapshot</h3>
              <p>TROPOMI passes once, around midday. Night-time and rush-hour pollution are mostly invisible to it.</p>
            </div>
            <div>
              <h3>Rates are estimates</h3>
              <p>Plume emission rates come from wind models and carry wide uncertainty. Treat them as an order of magnitude.</p>
            </div>
          </div>
        </section>

        <section className="section-inner mp-section" aria-labelledby="h-sources">
          <h2 id="h-sources">Sources and data</h2>
          <ul className="mp-sources">
            <li><a href="https://carbonmapper.org/data" target="_blank" rel="noreferrer">Carbon Mapper data portal</a>: methane plumes</li>
            <li><a href="https://firms.modaps.eosdis.nasa.gov/" target="_blank" rel="noreferrer">NASA FIRMS</a>: VIIRS 375 m active fire detections</li>
            <li><a href="https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S5P_OFFL_L3_NO2" target="_blank" rel="noreferrer">Sentinel-5P TROPOMI NO₂</a> and <a href="https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S5P_OFFL_L3_CH4" target="_blank" rel="noreferrer">CH₄</a> on Google Earth Engine</li>
            <li><a href="https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/" target="_blank" rel="noreferrer">Texas Railroad Commission</a> well locations and wellbore records</li>
            <li><a href="https://www.emnrd.nm.gov/ocd/" target="_blank" rel="noreferrer">New Mexico Oil Conservation Division</a> well records</li>
            <li><a href="https://earthquake.usgs.gov/earthquakes/search/" target="_blank" rel="noreferrer">USGS earthquake catalogue</a>, including <a href="https://www.beg.utexas.edu/texnet-cisr/texnet" target="_blank" rel="noreferrer">TexNet</a></li>
            <li>Basemap: OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors. Geocoding by Photon.</li>
          </ul>
          <p className="mp-files">
            Download what the map shows:{" "}
            <a href="/data/plumes.geojson">plumes</a>, <a href="/data/flares.geojson">flares</a>,{" "}
            <a href="/data/hotspots.geojson">hotspots</a>, <a href="/data/no2.grid.json">NO₂ grid</a>,{" "}
            <a href="/data/ch4.grid.json">methane grid</a>, and the <a href="/data/manifest.json">manifest</a> with
            sources and update times.
          </p>
        </section>
      </main>

      <footer className="site-footer mp-footer">
        <div className="section-inner">
          <p>
            Texas Hazard Radar · built by Tino, a graduate computer science student ·{" "}
            <a href="https://github.com/TinoTheGiant" target="_blank" rel="noreferrer">GitHub</a> ·{" "}
            <a href="/">Back to the map</a>
          </p>
        </div>
      </footer>
    </>
  );
}
