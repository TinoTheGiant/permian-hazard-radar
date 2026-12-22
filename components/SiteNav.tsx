"use client";

import { useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";

const LINKS = [
  { href: "#about", label: "About" },
  { href: "#guide", label: "How to use" },
  { href: "#map", label: "Map" },
  { href: "#trends", label: "Trends" },
  { href: "#operators", label: "Operators" },
  { href: "#film", label: "Video" },
  { href: "#how", label: "How it works" },
  { href: "#data", label: "Data" },
];

export default function SiteNav({ onOpenMap }: { onMethods?: () => void; onOpenMap: (e: { preventDefault: () => void }) => void }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(globalThis.scrollY > 8);
    onScroll();
    globalThis.addEventListener("scroll", onScroll, { passive: true });
    return () => globalThis.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <nav className={`site-nav ${scrolled ? "scrolled" : ""}`} aria-label="Main">
      <a className="brand" href="#top">
        <span className="brand-mark" aria-hidden="true">
          <span />
        </span>
        <span className="brand-name">
          Texas <b>Hazard Radar</b>
        </span>
      </a>
      <ul className="nav-links">
        {LINKS.map((l) => (
          <li key={l.href}>
            <a href={l.href}>{l.label}</a>
          </li>
        ))}
        <li>
          <a href="/methods">Methods</a>
        </li>
      </ul>
      <ThemeToggle />
      <a className="btn btn-ink btn-sm" href="#map" onClick={onOpenMap}>
        Explore the map <span aria-hidden="true">→</span>
      </a>
    </nav>
  );
}
