const STACK = ["Next.js", "TypeScript", "MapLibre GL", "Python", "Google Earth Engine", "GitHub Actions", "Vercel"];

const FACTS = [
  { k: "Area", v: "All of Texas: 696,000 km²" },
  { k: "Layers", v: "4 satellite datasets" },
  { k: "Refresh", v: "Daily, fully automated" },
  { k: "Cost to run", v: "$0: open data, free tiers" },
];

export default function About() {
  return (
    <section className="about" id="about" aria-labelledby="about-title">
      <div className="section-inner about-grid">
        <div>
          <p className="kicker">About</p>
          <h2 id="about-title">Why build a hazard radar?</h2>
          <p>
            Texas produces more oil and gas, and refines more fuel, than any other state, and the people who live near
            the wells, flares and plants breathe what that leaves behind. Most of it can&apos;t be seen: methane is invisible, flares burn at night, and
            nitrogen dioxide drifts over towns without a trace.
          </p>
          <p>
            Satellites already measure all of this, and the data is public. It&apos;s just scattered across research portals
            in formats only specialists use. This project pulls it into one plain map that anyone can check, with the
            limits spelled out.
          </p>
          <p>
            I&apos;m Tino, a graduate computer science student. I built this to show how open data, a small automated
            pipeline and careful design can turn something hidden into something people can act on.
          </p>
          <p className="about-links">
            <a href="https://github.com/TinoTheGiant" target="_blank" rel="noopener noreferrer">
              GitHub ↗
            </a>
          </p>
          <ul className="stack" aria-label="Built with">
            {STACK.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <dl className="about-facts">
          {FACTS.map((f) => (
            <div key={f.k}>
              <dt>{f.k}</dt>
              <dd>{f.v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
