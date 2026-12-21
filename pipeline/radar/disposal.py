"""Injection and disposal wells across Texas, from the Railroad Commission map.

The RRC map symbol says what each well is for. Every symbol that starts with
"Injection" is kept (salt-water disposal and enhanced-recovery injection).
The map uses them as context for the earthquake layer. The well list changes
slowly, so a fresh copy is fetched at most once a week.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import requests

from . import geojson
from .config import PUBLIC_DATA, USER_AGENT
from .operators import TX_WELLS_URL, _query
from .region import in_region

OUT = PUBLIC_DATA / "disposal.json"
MAX_AGE = timedelta(days=7)
WHERE = "GIS_SYMBOL_DESCRIPTION LIKE 'Injection%'"


def points(features: list[dict[str, Any]]) -> list[list[float]]:
    seen: set[tuple[float, float]] = set()
    out: list[list[float]] = []
    for f in features:
        g = f.get("geometry") or {}
        if "x" not in g or "y" not in g:
            continue
        lon, lat = round(float(g["x"]), 4), round(float(g["y"]), 4)
        if (lon, lat) in seen or not in_region(lon, lat):
            continue
        seen.add((lon, lat))
        out.append([lon, lat])
    out.sort()
    return out


def is_fresh(previous: dict[str, Any] | None, now: datetime) -> bool:
    if not previous or not previous.get("points") or not previous.get("generated"):
        return False
    try:
        made = datetime.fromisoformat(previous["generated"])
    except ValueError:
        return False
    return now - made < MAX_AGE


def run(now: datetime | None = None, session: requests.Session | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    now = now or datetime.now(timezone.utc)
    previous = geojson.read(OUT)
    if is_fresh(previous, now):
        data = previous
    else:
        s = session or requests.Session()
        s.headers.setdefault("User-Agent", USER_AGENT)
        feats = _query(s, TX_WELLS_URL, {"where": WHERE, "outFields": "OBJECTID", "returnGeometry": "true"})
        data = {"generated": now.isoformat(timespec="seconds"), "points": points(feats)}
    return data, {"format": "json", "count": len(data["points"])}
