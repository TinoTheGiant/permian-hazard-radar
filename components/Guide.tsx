const PHONE = [
  ["Open the map", "Tap “Explore the live map” below. It opens full screen so one finger pans and pinch zooms."],
  ["Search or browse", "Swipe the bottom panel up to search an address, school or town, or tap a quick pick like Midland or Port Arthur."],
  ["Tap a dot", "Tap any flare or plume for details and the operators of nearby wells. The panel slides down so you can see the map."],
  ["Change what you see", "In the panel, switch layers on or off and pick the time window. Tap ⓘ next to a layer to learn what it shows."],
  ["Go back", "Tap “Back to page” at the top to return here."],
];
const DESKTOP = [
  ["Explore in place", "The map sits right below. Scroll the page normally; hold Ctrl (⌘ on Mac) and scroll to zoom the map, or use + and −."],
  ["Search or browse", "Use the search box in the left panel, or a quick pick, to jump to a place and see what is within 5 km."],
  ["Hover, then click", "Point at a flare or plume to preview the nearby well operators. Click for the full card with dates, rates and sources."],
  ["Change what you see", "Toggle layers and time windows in the panel. “Permian” and “All Texas” at the bottom right switch the view; the Hotspots list jumps to the busiest areas."],
  ["Go big", "Press “Full screen” for an edge-to-edge map, and Esc or “Back to page” to leave."],
];
const DOTS = [
  ["flare", "Orange dot", "A flare site: gas burned at night. Brighter means more nights."],
  ["plume", "Purple dot", "A methane plume seen from orbit or aircraft. Bigger means a higher leak rate."],
  ["no2", "Teal shading", "Nitrogen dioxide in the air column, averaged over the last month."],
  ["hot", "Orange shading", "A hotspot: where satellites see the most plumes and active flares. Tap its label to zoom in."],
  ["box", "Dashed box", "The Permian Basin around Midland and Odessa, the busiest oil field in the country."],
];

function Steps({ items }: { items: string[][] }) {
  return (
    <ol className="guide-steps">
      {items.map(([t, b], i) => (
        <li key={t}>
          <span className="guide-n">{i + 1}</span>
          <div>
            <h4>{t}</h4>
            <p>{b}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function Guide() {
  return (
    <section className="guide" id="guide" aria-labelledby="guide-title">
      <div className="section-inner">
        <p className="kicker">Using the map</p>
        <h2 id="guide-title">Find out what&apos;s near you in under a minute.</h2>
        <div className="guide-grid">
          <article className="guide-card">
            <div className="guide-head"><span className="guide-device" aria-hidden><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg></span><h3>On a phone</h3></div>
            <Steps items={PHONE} />
          </article>
          <article className="guide-card">
            <div className="guide-head"><span className="guide-device" aria-hidden><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg></span><h3>On a computer</h3></div>
            <Steps items={DESKTOP} />
          </article>
        </div>
        <ul className="guide-dots" aria-label="Reading the map">
          {DOTS.map(([k, t, b]) => (
            <li key={k}>
              <span className={`gd gd-${k}`} aria-hidden />
              <span><b>{t}.</b> {b}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
