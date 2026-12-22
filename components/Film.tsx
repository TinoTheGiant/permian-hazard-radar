"use client";

import { useRef, useState } from "react";

const VIDEO_ID = "K5Ogf6T1oK8";
const TITLE = "The Texas glow you can see from space";

const CHAPTERS = [
  { t: 0, label: "The glow" },
  { t: 48, label: "Where the gas comes from" },
  { t: 129, label: "The price below zero" },
  { t: 193, label: "Three ways out" },
  { t: 291, label: "What it does to people" },
  { t: 399, label: "Under your feet" },
  { t: 477, label: "The ledger" },
  { t: 567, label: "The cheap part" },
  { t: 607, label: "One map" },
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Film() {
  // Null until someone presses play or picks a chapter: YouTube loads nothing before that.
  const [start, setStart] = useState<number | null>(null);
  const player = useRef<HTMLDivElement>(null);
  const play = (t: number) => {
    setStart(t);
    player.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <section className="film" id="film" aria-labelledby="film-title">
      <div className="section-inner">
        <p className="kicker">Watch · 11 minutes</p>
        <h2 id="film-title">{TITLE}</h2>
        <p className="film-lede">
          Where the gas comes from, why companies burn something people pay for, what the health studies do and
          don&apos;t show, and what Texas gets in return.
        </p>
        <div className="film-grid">
          <div className="film-player" ref={player}>
            {start === null ? (
              <button type="button" className="film-play" onClick={() => play(0)} aria-label={`Play video: ${TITLE}`}>
                <img src="/video/poster.jpg" alt="" width={1280} height={720} loading="lazy" />
                <span className="film-play-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                </span>
              </button>
            ) : (
              <iframe
                key={start}
                src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&playsinline=1&rel=0&start=${start}`}
                title={TITLE}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            )}
          </div>
          <ol className="film-chapters" aria-label="Chapters">
            {CHAPTERS.map((c) => (
              <li key={c.t}>
                <button type="button" onClick={() => play(c.t)}>
                  <span className="film-time">{clock(c.t)}</span> {c.label}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <p className="film-note">
          The health studies show associations, not what caused any one person&apos;s illness. Map counts in the video
          are from December 21, 2026. Narration, music and sound effects were made with ElevenLabs.{" "}
          <a href={`https://youtu.be/${VIDEO_ID}`} target="_blank" rel="noopener noreferrer">
            Watch on YouTube ↗
          </a>
        </p>
      </div>
    </section>
  );
}
