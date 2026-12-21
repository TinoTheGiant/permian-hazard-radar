const STEPS = [
  {
    n: "01",
    title: "Satellites look down",
    body: "Imaging spectrometers on Tanager-1 and NASA's EMIT spot single methane plumes. VIIRS sees flares burning at night. TROPOMI maps nitrogen dioxide and methane across the basin, and all of Texas, every day.",
    tag: "Tanager-1 · EMIT · VIIRS · TROPOMI",
  },
  {
    n: "02",
    title: "A pipeline cleans it up",
    body: "Every morning a Python job pulls the newest data, groups night-time hot spots into flare sites, averages the satellite grids and publishes small files. No servers, no API keys in the browser.",
    tag: "Python · Earth Engine · GitHub Actions",
  },
  {
    n: "03",
    title: "You check your block",
    body: "Search an address, school or town to see what was detected within 5 km, how recently, and how the air there compares with the rest of the basin or the state.",
    tag: "Next.js · MapLibre · OpenStreetMap",
  },
];

export default function HowItWorks({ onMethods }: { onMethods: () => void }) {
  return (
    <section className="how" id="how" aria-labelledby="how-title">
      <div className="section-inner">
        <p className="kicker">How it works</p>
        <h2 id="how-title">From orbit to your street, every day.</h2>
        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.n} className="step">
              <span className="step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
              <span className="step-tag">{s.tag}</span>
            </li>
          ))}
        </ol>
        <div className="caveat">
          <p>
            <b>What it can&apos;t tell you.</b> A dot means something was detected near that spot. It isn&apos;t a finding
            that any company broke a rule, and no dot doesn&apos;t mean no leak: clouds and gaps between satellite passes hide
            things.
          </p>
          <button className="link" onClick={onMethods}>
            Read the full methods
          </button>
        </div>
      </div>
    </section>
  );
}
