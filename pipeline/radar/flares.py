"""Gas flares from NASA FIRMS VIIRS night-time thermal detections.

VIIRS sees any hot spot about 375 m across. In the Permian at night almost all
persistent hot spots are gas flares, so we keep night detections only, store a
rolling history, and cluster detections into flare *sites*.

API docs: https://firms.modaps.eosdis.nasa.gov/api/area/
Needs a free MAP_KEY: https://firms.modaps.eosdis.nasa.gov/api/map_key/
"""

from __future__ import annotations

import csv
import io
import math
import os
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Iterable

import requests

from . import geojson
from .region import in_region
from .config import TEXAS_BBOX, CACHE_DIR, FLARE_HISTORY_DAYS, USER_AGENT, WINDOWS

FIRMS_URL = "https://firms.modaps.eosdis.nasa.gov/api/area/csv/{key}/{source}/{bbox}/{days}"
# With a start date the API returns [date, date + days - 1]; days may be 1..10.
FIRMS_DATED_URL = FIRMS_URL + "/{start}"
BACKFILL_CHUNK_DAYS = 10
# Older nights may have moved from the near-real-time feed to standard processing.
SP_FALLBACK = {"VIIRS_SNPP_NRT": "VIIRS_SNPP_SP", "VIIRS_NOAA20_NRT": "VIIRS_NOAA20_SP", "VIIRS_NOAA21_NRT": "VIIRS_NOAA21_SP"}
SOURCES = ("VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT")
CACHE_FILE = CACHE_DIR / "firms_night_detections.csv"
CACHE_FIELDS = ("lat", "lon", "date", "time", "satellite", "frp")

# Detections closer than this belong to the same site. VIIRS I-band pixels are
# ~375 m, and geolocation wobbles by about a pixel between overpasses.
CLUSTER_RADIUS_M = 500.0


@dataclass(frozen=True)
class Detection:
    lat: float
    lon: float
    date: str  # YYYY-MM-DD
    time: str  # HHMM UTC
    satellite: str
    frp: float  # fire radiative power, MW

    @property
    def key(self) -> tuple[Any, ...]:
        return (round(self.lat, 4), round(self.lon, 4), self.date, self.time, self.satellite)


def parse_firms_csv(text: str) -> list[Detection]:
    """Parse a FIRMS area CSV, keeping night-time rows only."""
    if not text.strip() or text.lstrip().lower().startswith(("invalid", "error")):
        raise RuntimeError(f"FIRMS returned an error: {text.strip()[:200]}")
    out: list[Detection] = []
    for row in csv.DictReader(io.StringIO(text)):
        if (row.get("daynight") or "").upper() != "N":
            continue
        try:
            out.append(
                Detection(
                    lat=float(row["latitude"]),
                    lon=float(row["longitude"]),
                    date=row["acq_date"],
                    time=str(row.get("acq_time", "")).zfill(4),
                    satellite=row.get("satellite", ""),
                    frp=float(row.get("frp") or 0.0),
                )
            )
        except (KeyError, ValueError):
            continue
    return out


def fetch_recent(map_key: str, days: int = 5, session: requests.Session | None = None) -> list[Detection]:
    session = session or requests.Session()
    session.headers.setdefault("User-Agent", USER_AGENT)
    bbox = ",".join(str(v) for v in TEXAS_BBOX)
    detections: list[Detection] = []
    for source in SOURCES:
        url = FIRMS_URL.format(key=map_key, source=source, bbox=bbox, days=days)
        resp = session.get(url, timeout=120)
        resp.raise_for_status()
        detections.extend(d for d in parse_firms_csv(resp.text) if in_region(d.lon, d.lat))
    return detections


def missing_span(detections: list[Detection], today: date, keep_days: int, fresh_days: int) -> tuple[date, date] | None:
    """The stretch of history the cache lacks: from the start of the window to its
    earliest cached night (or to where the routine fetch begins if it's empty)."""
    start = today - timedelta(days=keep_days - 1)
    routine = today - timedelta(days=fresh_days - 1)
    earliest = min((date.fromisoformat(d.date) for d in detections), default=routine)
    end = min(earliest, routine) - timedelta(days=1)
    return (start, end) if end >= start else None


def backfill(map_key: str, start: date, end: date, session: requests.Session | None = None) -> tuple[list[Detection], list[str]]:
    """Fetch nights from start to end inclusive in 10-day chunks. A failed chunk
    falls back to the standard-processing feed and is otherwise skipped, so one bad
    request never stops the daily refresh."""
    session = session or requests.Session()
    session.headers.setdefault("User-Agent", USER_AGENT)
    bbox = ",".join(str(v) for v in TEXAS_BBOX)
    out: list[Detection] = []
    problems: list[str] = []
    day = start
    while day <= end:
        days = min(BACKFILL_CHUNK_DAYS, (end - day).days + 1)
        for source in SOURCES:
            got = None
            for src in (source, SP_FALLBACK.get(source)):
                if not src:
                    continue
                try:
                    resp = session.get(FIRMS_DATED_URL.format(key=map_key, source=src, bbox=bbox, days=days, start=day.isoformat()), timeout=120)
                    resp.raise_for_status()
                    got = [d for d in parse_firms_csv(resp.text) if in_region(d.lon, d.lat)]
                except (requests.RequestException, RuntimeError) as exc:
                    problems.append(f"{src} {day}: {type(exc).__name__}")
                    continue
                if got:
                    break
            out.extend(got or [])
        day += timedelta(days=days)
    return out, problems


def load_cache(path: Path = CACHE_FILE) -> list[Detection]:
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as fh:
        return [
            Detection(float(r["lat"]), float(r["lon"]), r["date"], r["time"], r["satellite"], float(r["frp"]))
            for r in csv.DictReader(fh)
        ]


def save_cache(detections: Iterable[Detection], path: Path = CACHE_FILE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = sorted(detections, key=lambda d: (d.date, d.time, d.lat, d.lon))
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(CACHE_FIELDS)
        for d in rows:
            writer.writerow([f"{d.lat:.5f}", f"{d.lon:.5f}", d.date, d.time, d.satellite, f"{d.frp:.2f}"])


def merge(old: Iterable[Detection], new: Iterable[Detection], today: date, keep_days: int) -> list[Detection]:
    """Union old and new detections, drop duplicates and anything too old."""
    cutoff = (today - timedelta(days=keep_days)).isoformat()
    by_key: dict[tuple[Any, ...], Detection] = {}
    for d in list(old) + list(new):
        if d.date >= cutoff:
            by_key[d.key] = d
    return list(by_key.values())


def _meters_per_degree(lat: float) -> tuple[float, float]:
    return 111_320.0 * math.cos(math.radians(lat)), 110_574.0


def cluster(detections: list[Detection], radius_m: float = CLUSTER_RADIUS_M) -> list[list[Detection]]:
    """Group detections into sites: single-linkage within ``radius_m``.

    Uses a uniform grid with cell size equal to the radius so each point only
    compares against its 3x3 neighbourhood, then union-find to merge chains.
    """
    if not detections:
        return []
    ref_lat = sum(d.lat for d in detections) / len(detections)
    mx, my = _meters_per_degree(ref_lat)
    xy = [(d.lon * mx, d.lat * my) for d in detections]

    parent = list(range(len(detections)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for i, (x, y) in enumerate(xy):
        grid[(int(x // radius_m), int(y // radius_m))].append(i)

    r2 = radius_m * radius_m
    for (cx, cy), members in grid.items():
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                others = grid.get((cx + dx, cy + dy))
                if not others:
                    continue
                for i in members:
                    xi, yi = xy[i]
                    for j in others:
                        if j <= i:
                            continue
                        xj, yj = xy[j]
                        if (xi - xj) ** 2 + (yi - yj) ** 2 <= r2:
                            union(i, j)

    groups: dict[int, list[Detection]] = defaultdict(list)
    for i, d in enumerate(detections):
        groups[find(i)].append(d)
    return list(groups.values())


def sites_to_features(groups: list[list[Detection]], today: date) -> list[dict[str, Any]]:
    """Summarise each site for every time window the site offers."""
    features: list[dict[str, Any]] = []
    for idx, group in enumerate(groups):
        lat = sum(d.lat for d in group) / len(group)
        lon = sum(d.lon for d in group) / len(group)
        props: dict[str, Any] = {
            "id": f"flare-{lat:.4f}-{lon:.4f}",
            "last_seen": max(d.date for d in group),
            "first_seen": min(d.date for d in group),
        }
        for window in WINDOWS:
            cutoff = (today - timedelta(days=window)).isoformat()
            recent = [d for d in group if d.date > cutoff]
            nights = len({d.date for d in recent})
            props[f"n{window}"] = nights
            props[f"frp{window}"] = round(sum(d.frp for d in recent) / len(recent), 1) if recent else 0
        features.append(geojson.point(lon, lat, props))
    features.sort(key=lambda f: f["properties"][f"n{WINDOWS[-1]}"], reverse=True)
    return features


def run(today: date | None = None) -> dict[str, Any]:
    map_key = os.environ.get("FIRMS_MAP_KEY")
    if not map_key:
        raise RuntimeError("FIRMS_MAP_KEY is not set")
    today = today or date.today()
    days = int(os.environ.get("FIRMS_DAY_RANGE", "5"))
    cached = load_cache()
    span = missing_span(cached, today, FLARE_HISTORY_DAYS, days)
    if span:
        older, problems = backfill(map_key, *span)
        print(f"[flares] backfilled {span[0]}..{span[1]}: {len(older)} detections" + (f", {len(problems)} chunk(s) failed" if problems else ""))
        cached += older
    detections = merge(cached, fetch_recent(map_key, days=days), today, FLARE_HISTORY_DAYS)
    save_cache(detections)
    return geojson.feature_collection(sites_to_features(cluster(detections), today))
