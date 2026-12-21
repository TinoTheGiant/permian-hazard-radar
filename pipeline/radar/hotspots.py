"""Find the areas where detections are densest and give them recognisable names.

Recent plumes and active flare sites are counted on a coarse grid; neighbouring
busy cells are joined into regions, and the busiest regions become hotspots.
A hotspot is a place where satellites keep seeing activity, nothing more.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from typing import Any

from . import geojson

CELL = 0.25  # degrees
MIN_CELL = 6  # detections for a cell to count as busy
MIN_TOTAL = 15  # detections for a region to count as a hotspot
MAX_HOTSPOTS = 8
PLUME_DAYS = 365

# Familiar names for the regions that tend to show up; nearest within NAME_KM wins.
PLACES = [
    ("Delaware Basin (Permian)", -103.6, 31.9),
    ("Midland Basin (Permian)", -101.9, 31.9),
    ("Permian Basin", -102.8, 31.9),
    ("Eagle Ford Shale", -98.9, 28.6),
    ("Houston Ship Channel", -95.1, 29.7),
    ("Beaumont–Port Arthur", -94.0, 29.95),
    ("Dallas–Fort Worth", -97.0, 32.8),
    ("Haynesville Shale", -94.2, 32.2),
    ("Anadarko Basin", -100.9, 35.6),
    ("Corpus Christi", -97.4, 27.8),
    ("Freeport", -95.4, 29.0),
]
NAME_KM = 160


def _km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    x = math.radians(lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2))
    y = math.radians(lat2 - lat1)
    return 6371 * math.hypot(x, y)


def name_for(lon: float, lat: float, taken: set[str]) -> str:
    best = min(PLACES, key=lambda p: _km(lon, lat, p[1], p[2]))
    if _km(lon, lat, best[1], best[2]) <= NAME_KM and best[0] not in taken:
        return best[0]
    return f"Hotspot near {abs(lat):.1f}°N {abs(lon):.1f}°W"


def _cell(lon: float, lat: float) -> tuple[int, int]:
    return math.floor(lon / CELL), math.floor(lat / CELL)


def find(plume_points: list[tuple[float, float]], flare_points: list[tuple[float, float]]) -> list[dict[str, Any]]:
    counts: dict[tuple[int, int], list[int]] = {}
    for kind, pts in ((0, plume_points), (1, flare_points)):
        for lon, lat in pts:
            counts.setdefault(_cell(lon, lat), [0, 0])[kind] += 1
    busy = {c for c, (p, f) in counts.items() if p + f >= MIN_CELL}
    seen: set[tuple[int, int]] = set()
    regions = []
    for start in sorted(busy):
        if start in seen:
            continue
        stack, members = [start], []
        seen.add(start)
        while stack:
            cx, cy = stack.pop()
            members.append((cx, cy))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    n = (cx + dx, cy + dy)
                    if n in busy and n not in seen:
                        seen.add(n)
                        stack.append(n)
        p = sum(counts[m][0] for m in members)
        f = sum(counts[m][1] for m in members)
        if p + f >= MIN_TOTAL:
            regions.append((p + f, p, f, members))
    regions.sort(key=lambda r: -r[0])
    out, taken = [], set()
    for rank, (total, p, f, members) in enumerate(regions[:MAX_HOTSPOTS], start=1):
        wsum = sum(sum(counts[m]) for m in members)
        lon = sum((m[0] + 0.5) * CELL * sum(counts[m]) for m in members) / wsum
        lat = sum((m[1] + 0.5) * CELL * sum(counts[m]) for m in members) / wsum
        name = name_for(lon, lat, taken)
        taken.add(name)
        xs = [m[0] for m in members]
        ys = [m[1] for m in members]
        bbox = [min(xs) * CELL, min(ys) * CELL, (max(xs) + 1) * CELL, (max(ys) + 1) * CELL]
        out.append(
            {
                "type": "Feature",
                "geometry": {"type": "MultiPolygon", "coordinates": outline(members)},
                "properties": {
                    "rank": rank,
                    "name": name,
                    "plumes": p,
                    "flares": f,
                    "total": total,
                    "center": [round(lon, 3), round(lat, 3)],
                    "bbox": [round(v, 3) for v in bbox],
                },
            }
        )
    return out


def outline(members: list[tuple[int, int]]) -> list[list[list[list[float]]]]:
    """Cells as one square each; the map draws their union with a fill and a soft edge."""
    return [
        [[[x * CELL, y * CELL], [(x + 1) * CELL, y * CELL], [(x + 1) * CELL, (y + 1) * CELL], [x * CELL, (y + 1) * CELL], [x * CELL, y * CELL]]]
        for x, y in members
    ]


def run(plumes: dict[str, Any], flares: dict[str, Any], today: date | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    cutoff = ((today or date.today()) - timedelta(days=PLUME_DAYS)).isoformat()
    pp = [tuple(f["geometry"]["coordinates"]) for f in plumes["features"] if f["properties"].get("date", "") >= cutoff]
    fp = [tuple(f["geometry"]["coordinates"]) for f in flares["features"] if f["properties"].get("n90", 0) > 0]
    feats = find(pp, fp)
    meta = {"cell_deg": CELL, "plume_days": PLUME_DAYS, "names": [f["properties"]["name"] for f in feats]}
    return geojson.feature_collection(feats), meta
