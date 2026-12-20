// Text wordmarks, not official logos: NASA's insignia and Google's marks can't be
// used on third-party sites without permission, and logos would imply endorsement.
const SOURCES = [
  { name: "NASA", sub: "FIRMS · EMIT", href: "https://firms.modaps.eosdis.nasa.gov", cls: "wm-nasa" },
  { name: "Google Earth Engine", sub: "processing", href: "https://earthengine.google.com", cls: "wm-gee" },
  { name: "Copernicus", sub: "Sentinel-5P", href: "https://sentinels.copernicus.eu/web/sentinel/missions/sentinel-5p", cls: "wm-cop" },
  { name: "NOAA", sub: "VIIRS", href: "https://www.star.nesdis.noaa.gov/jpss/VIIRS.php", cls: "wm-noaa" },
  { name: "Carbon Mapper", sub: "Tanager-1", href: "https://carbonmapper.org", cls: "wm-cm" },
  { name: "OpenStreetMap", sub: "basemap", href: "https://www.openstreetmap.org/copyright", cls: "wm-osm" },
];

export default function SourceStrip() {
  return (
    <section className="source-strip" aria-labelledby="sources-title">
      <div className="section-inner strip-inner">
        <p id="sources-title" className="strip-label">Built on open data from</p>
        <ul>
          {SOURCES.map((s) => (
            <li key={s.name}>
              <a href={s.href} target="_blank" rel="noreferrer" className={`wordmark ${s.cls}`}>
                <span className="wm-name">{s.name}</span>
                <span className="wm-sub">{s.sub}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
