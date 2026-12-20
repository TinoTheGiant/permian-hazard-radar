"""Methane plumes from the Carbon Mapper public catalog.

Carbon Mapper publishes plume detections from Tanager-1, EMIT and airborne
imaging spectrometers. The annotated-plume endpoint is public for published
data, so no API key is needed.

API docs: https://api.carbonmapper.org/api/v1/docs
"""

from __future__ import annotations

import time
from datetime import datetime
from typing import Any, Iterable

import requests

from . import geojson
from .config import BBOX, USER_AGENT

CATALOG_URL = "https://api.carbonmapper.org/api/v1/catalog/plumes/annotated"
PAGE_SIZE = 1000  # the server's maximum
MAX_PLUMES = 20000  # safety stop

INSTRUMENT_NAMES = {
    "tan": "Tanager-1 (satellite)",
    "emi": "EMIT (ISS)",
    "ang": "AVIRIS-NG (aircraft)",
    "av3": "AVIRIS-3 (aircraft)",
    "gao": "GAO (aircraft)",
}

SECTOR_NAMES = {
    "1B2": "Oil & gas",
    "1B1a": "Coal mining",
    "6A": "Solid waste",
    "4B": "Livestock",
    "other": "Other",
}


def _get(session: requests.Session, params: dict[str, Any]) -> dict[str, Any]:
    delay = 2.0
    for attempt in range(6):
        resp = session.get(CATALOG_URL, params=params, timeout=60)
        if resp.status_code in (429, 500, 502, 503, 504) and attempt < 5:
            time.sleep(float(resp.headers.get("Retry-After", delay)))
            delay *= 2
            continue
        resp.raise_for_status()
        return resp.json()
    raise RuntimeError("unreachable")


def fetch_raw(session: requests.Session | None = None) -> list[dict[str, Any]]:
    """Download every published methane plume inside the study region."""
    session = session or requests.Session()
    session.headers.setdefault("User-Agent", USER_AGENT)
    items: list[dict[str, Any]] = []
    offset = 0
    while offset < MAX_PLUMES:
        params: dict[str, Any] = {
            "plume_gas": "CH4",
            "limit": PAGE_SIZE,
            "offset": offset,
            "sort": "desc",
            # The catalog wants the bbox as four repeated keys.
            "bbox": [str(v) for v in BBOX],
        }
        page = _get(session, params)
        batch = page.get("items") or []
        items.extend(batch)
        if len(batch) < PAGE_SIZE:
            break
        offset += PAGE_SIZE
    return items


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def _num(value: Any) -> float | None:
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return f if f == f else None  # drop NaN


def to_features(items: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Turn raw catalog items into map-ready point features.

    Plumes flagged "bad" are dropped. Duplicate plume ids keep the first copy.
    """
    seen: set[str] = set()
    features: list[dict[str, Any]] = []
    west, south, east, north = BBOX
    for item in items:
        pid = item.get("plume_id") or item.get("id")
        if not pid or pid in seen:
            continue
        if (item.get("plume_quality") or "").lower() == "bad":
            continue
        geom = item.get("geometry_json") or {}
        center = geojson.centroid(geom)
        if center is None:
            continue
        lon, lat = center
        if not (west <= lon <= east and south <= lat <= north):
            continue
        when = _parse_time(item.get("scene_timestamp"))
        if when is None:
            continue
        seen.add(pid)
        instrument = (item.get("instrument") or "").lower()
        sector = item.get("sector") or "other"
        emission = _num(item.get("emission_auto"))
        uncertainty = _num(item.get("emission_uncertainty_auto"))
        features.append(
            geojson.point(
                lon,
                lat,
                {
                    "id": pid,
                    "ts": int(when.timestamp()),
                    "date": when.date().isoformat(),
                    "emission": round(emission) if emission is not None else None,
                    "uncertainty": round(uncertainty) if uncertainty is not None else None,
                    "wind": round(_num(item.get("wind_speed_avg_auto")) or 0, 1) or None,
                    "instrument": INSTRUMENT_NAMES.get(instrument, instrument or "unknown"),
                    "sector": SECTOR_NAMES.get(sector, sector),
                    "quality": item.get("plume_quality") or "unrated",
                },
            )
        )
    features.sort(key=lambda f: f["properties"]["ts"], reverse=True)
    return features


def run() -> dict[str, Any]:
    features = to_features(fetch_raw())
    return geojson.feature_collection(features)
