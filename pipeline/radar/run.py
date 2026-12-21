"""Refresh every data layer and write public/data/manifest.json.

Each layer is fetched on its own. If one source fails or has no credentials,
its previous file is kept and the manifest says so, so one outage never
blanks the whole map.

Usage:  python -m radar.run [--only plumes,flares,operators,hotspots,trends,quakes,disposal,no2,ch4]
"""

from __future__ import annotations

import argparse
import sys
import traceback
from datetime import date, datetime, timezone
from typing import Any, Callable

from . import disposal, flares, geojson, hotspots, operators, plumes, quakes, trends, tropomi
from .config import BBOX, PUBLIC_DATA, WINDOWS

MANIFEST = PUBLIC_DATA / "manifest.json"

SOURCES = {
    "plumes": {
        "name": "Carbon Mapper methane plumes",
        "url": "https://data.carbonmapper.org",
        "credit": "Carbon Mapper (Tanager-1, EMIT, airborne)",
    },
    "flares": {
        "name": "NASA FIRMS VIIRS night-time thermal detections",
        "url": "https://firms.modaps.eosdis.nasa.gov",
        "credit": "NASA FIRMS / NOAA VIIRS",
    },
    "no2": {
        "name": "Sentinel-5P TROPOMI tropospheric NO₂",
        "url": "https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S5P_OFFL_L3_NO2",
        "credit": "Copernicus Sentinel-5P via Google Earth Engine",
    },
    "operators": {
        "name": "Operators of wells near each plume and flare",
        "url": "https://www.rrc.texas.gov/resource-center/research/data-sets-available-for-download/",
        "credit": "Texas Railroad Commission; New Mexico Oil Conservation Division",
    },
    "hotspots": {
        "name": "Hotspots: areas with the densest recent plumes and active flares",
        "url": "https://github.com/TinoTheGiant",
        "credit": "Derived from Carbon Mapper and NASA FIRMS detections",
    },
    "trends": {
        "name": "Trends: flare sites burning each night, plume detections per quarter",
        "url": "https://github.com/TinoTheGiant",
        "credit": "Derived from NASA FIRMS and Carbon Mapper detections",
    },
    "quakes": {
        "name": "Earthquakes, magnitude 2 and up, since 2017",
        "url": "https://earthquake.usgs.gov/earthquakes/search/",
        "credit": "USGS ComCat, including TexNet (Bureau of Economic Geology)",
    },
    "disposal": {
        "name": "Injection and disposal wells",
        "url": "https://gis.rrc.texas.gov/GISViewer/",
        "credit": "Texas Railroad Commission",
    },
    "ch4": {
        "name": "Sentinel-5P TROPOMI column methane",
        "url": "https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S5P_OFFL_L3_CH4",
        "credit": "Copernicus Sentinel-5P via Google Earth Engine",
    },
}


SECRET_MARKERS = ("PRIVATE KEY", "private_key", "client_email", "service_account", "MAP_KEY=")


def safe_error(exc: Exception) -> str:
    """Error text for manifest.json, which is public: drop anything that could echo a credential."""
    msg = f"{type(exc).__name__}: {exc}"
    if any(m in msg for m in SECRET_MARKERS):
        return f"{type(exc).__name__}: details withheld (may contain credentials)"
    return msg[:300]


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def refresh_layer(key: str, fetch: Callable[[], tuple[dict[str, Any], dict[str, Any]]], previous: dict[str, Any]) -> dict[str, Any]:
    entry: dict[str, Any] = {**SOURCES[key], **{k: v for k, v in previous.items() if k not in SOURCES[key]}}
    try:
        collection, meta = fetch()
        if meta.get("format") == "grid":
            geojson.write(PUBLIC_DATA / f"{key}.grid.json", collection)
            count = meta.get("count", 0)
        elif meta.get("format") == "json":
            geojson.write(PUBLIC_DATA / f"{key}.json", collection)
            count = meta.get("count", 0)
        else:
            geojson.write(PUBLIC_DATA / f"{key}.geojson", collection)
            count = len(collection["features"])
        entry.update(meta)
        entry.update(status="ok", updated_at=now_iso(), count=count, error=None)
        print(f"[{key}] ok: {entry['count']} features")
    except Exception as exc:  # keep going; report in the manifest
        traceback.print_exc()
        had_data = previous.get("status") in ("ok", "stale")
        entry.update(status="stale" if had_data else "pending", error=safe_error(exc))
        print(f"[{key}] failed: {exc}", file=sys.stderr)
    return entry


def refresh_operators(previous: dict[str, Any]) -> dict[str, Any]:
    """Add nearby-operator context to the plume and flare files already on disk."""
    entry: dict[str, Any] = {**SOURCES["operators"], **{k: v for k, v in previous.items() if k not in SOURCES["operators"]}}
    try:
        pl = geojson.read(PUBLIC_DATA / "plumes.geojson") or {"type": "FeatureCollection", "features": []}
        fl = geojson.read(PUBLIC_DATA / "flares.geojson") or {"type": "FeatureCollection", "features": []}
        meta = operators.run(pl, fl)
        geojson.write(PUBLIC_DATA / "plumes.geojson", pl)
        geojson.write(PUBLIC_DATA / "flares.geojson", fl)
        entry.update(meta)
        entry.update(status="ok", error=None)
        print(f"[operators] ok: {meta['plumes_matched']} plumes, {meta['flares_matched']} flares matched")
    except Exception as exc:
        traceback.print_exc()
        entry.update(status="stale" if previous.get("status") in ("ok", "stale") else "pending", error=safe_error(exc))
        print(f"[operators] failed: {exc}", file=sys.stderr)
        # The plume and flare steps rewrite their files without operator context, so a
        # failed run would otherwise leave the map and leaderboard empty. Match against
        # the wells already cached instead, with no network calls.
        try:
            pl = geojson.read(PUBLIC_DATA / "plumes.geojson") or {"type": "FeatureCollection", "features": []}
            fl = geojson.read(PUBLIC_DATA / "flares.geojson") or {"type": "FeatureCollection", "features": []}
            meta = operators.run(pl, fl, offline=True)
            geojson.write(PUBLIC_DATA / "plumes.geojson", pl)
            geojson.write(PUBLIC_DATA / "flares.geojson", fl)
            entry.update(plumes_matched=meta["plumes_matched"], flares_matched=meta["flares_matched"])
            print(f"[operators] used cached wells: {meta['plumes_matched']} plumes, {meta['flares_matched']} flares matched")
        except Exception:
            traceback.print_exc()
    return entry


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="plumes,flares,operators,hotspots,trends,quakes,disposal,no2,ch4")
    args = parser.parse_args(argv)
    wanted = [k.strip() for k in args.only.split(",") if k.strip()]

    manifest = geojson.read(MANIFEST) or {}
    layers: dict[str, Any] = manifest.get("layers", {})
    today = date.today()
    ee_holder: dict[str, Any] = {}

    def ee() -> Any:
        if "ee" not in ee_holder:
            ee_holder["ee"] = tropomi.init_earth_engine()
        return ee_holder["ee"]

    fetchers: dict[str, Callable[[], tuple[dict[str, Any], dict[str, Any]]]] = {
        "plumes": lambda: (plumes.run(), {}),
        "flares": lambda: (flares.run(today), {"history_days": max(WINDOWS)}),
        "no2": lambda: tropomi.run("no2", today, ee()),
        "ch4": lambda: tropomi.run("ch4", today, ee()),
        "trends": lambda: (lambda d, m: (d, {**m, "format": "json"}))(*trends.run(
            geojson.read(PUBLIC_DATA / "plumes.geojson") or {"features": []},
            geojson.read(PUBLIC_DATA / "trends.json"),
            today,
            max(WINDOWS),
        )),
        "quakes": lambda: quakes.run(today),
        "disposal": lambda: disposal.run(),
        "hotspots": lambda: hotspots.run(
            geojson.read(PUBLIC_DATA / "plumes.geojson") or {"features": []},
            geojson.read(PUBLIC_DATA / "flares.geojson") or {"features": []},
            today,
        ),
    }
    for key in wanted:
        if key == "operators":
            layers[key] = refresh_operators(layers.get(key, {}))
            continue
        layers[key] = refresh_layer(key, fetchers[key], layers.get(key, {}))

    manifest.update(generated_at=now_iso(), bbox=list(BBOX), windows=list(WINDOWS), layers=layers)
    geojson.write(MANIFEST, manifest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
