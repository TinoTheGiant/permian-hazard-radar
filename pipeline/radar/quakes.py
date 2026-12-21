"""Earthquakes in and around Texas, from the USGS ComCat catalogue.

ComCat merges the TexNet network ("tx") with the national networks, so this
one query covers the state. West Texas quakes have climbed since about 2017;
TexNet and Railroad Commission studies link many of them to deep wastewater
disposal. The site shows quakes beside disposal wells as context only: a quake
near a disposal well is not proof that the well caused it.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

import requests

from .config import TEXAS_BBOX, USER_AGENT
from .region import in_basin, in_region

URL = "https://earthquake.usgs.gov/fdsnws/event/1/query"
START = "2017-01-01"
MIN_MAG = 2.0


def params(today: date) -> dict[str, Any]:
    west, south, east, north = TEXAS_BBOX
    return {
        "format": "geojson",
        "starttime": START,
        "endtime": today.isoformat(),
        "minmagnitude": MIN_MAG,
        "minlatitude": south,
        "maxlatitude": north,
        "minlongitude": west,
        "maxlongitude": east,
        "orderby": "time",
        "eventtype": "earthquake",
    }


def parse(data: dict[str, Any]) -> dict[str, Any]:
    """Keep Texas (and the focus box) events with a magnitude; slim the props."""
    out = []
    seen: set[str] = set()
    for f in data.get("features") or []:
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        coords = g.get("coordinates") or []
        mag, ts = p.get("mag"), p.get("time")
        if len(coords) < 2 or mag is None or ts is None:
            continue
        lon, lat = float(coords[0]), float(coords[1])
        if not in_region(lon, lat):
            continue
        qid = str(f.get("id") or f"{lon:.3f},{lat:.3f},{ts}")
        if qid in seen:
            continue
        seen.add(qid)
        when = datetime.fromtimestamp(ts / 1000, tz=timezone.utc)
        depth = coords[2] if len(coords) > 2 and coords[2] is not None else None
        out.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [round(lon, 4), round(lat, 4)]},
            "properties": {
                "id": qid,
                "mag": round(float(mag), 1),
                "date": when.date().isoformat(),
                "year": when.year,
                "depth_km": round(float(depth), 1) if depth is not None else None,
                "place": (p.get("place") or "")[:80],
                "net": p.get("net") or "",
            },
        })
    out.sort(key=lambda f: f["properties"]["date"], reverse=True)
    return {"type": "FeatureCollection", "features": out}


def by_year(fc: dict[str, Any]) -> list[dict[str, int]]:
    """Quakes per year: all of Texas, inside the Permian box, and Permian M4+."""
    rows: dict[int, dict[str, int]] = {}
    for f in fc["features"]:
        p = f["properties"]
        r = rows.setdefault(p["year"], {"year": p["year"], "texas": 0, "permian": 0, "permian_m4": 0})
        r["texas"] += 1
        lon, lat = f["geometry"]["coordinates"]
        if in_basin(lon, lat):
            r["permian"] += 1
            if p["mag"] >= 4:
                r["permian_m4"] += 1
    return [rows[y] for y in sorted(rows)]


def run(today: date, session: requests.Session | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    s = session or requests.Session()
    s.headers.setdefault("User-Agent", USER_AGENT)
    r = s.get(URL, params=params(today), timeout=120)
    r.raise_for_status()
    fc = parse(r.json())
    mags = [f["properties"]["mag"] for f in fc["features"]]
    return fc, {"since": START, "min_mag": MIN_MAG, "max_mag": max(mags) if mags else None, "by_year": by_year(fc)}
