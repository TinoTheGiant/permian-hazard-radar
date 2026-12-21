"""Regional methane and NO2 averages from Sentinel-5P TROPOMI via Earth Engine.

TROPOMI pixels are several kilometres across, so this layer shows *where* the
air over the basin is enriched, not which facility is responsible. We average
recent days to fill gaps from clouds, resample onto a regular grid and export
each cell as a small square polygon.

Needs a Google Earth Engine service account (free for non-commercial use):
  EE_SERVICE_ACCOUNT_JSON  the key file's JSON text
  EE_PROJECT               the Google Cloud project registered with Earth Engine
"""

from __future__ import annotations

import base64
import json
import os
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from . import geojson
from .config import BBOX, TEXAS_BBOX
from .region import in_basin, in_texas


@dataclass(frozen=True)
class Product:
    key: str
    collection: str
    band: str
    days: int  # averaging window
    cell: float  # grid size in degrees inside the Permian focus box
    state_cell: float  # coarser grid size for the rest of Texas
    scale: float  # multiply raw values by this
    unit: str
    label: str


PRODUCTS = {
    "no2": Product(
        key="no2",
        collection="COPERNICUS/S5P/OFFL/L3_NO2",
        band="tropospheric_NO2_column_number_density",
        days=30,
        cell=0.025,
        state_cell=0.1,
        scale=1e6,  # mol/m² -> µmol/m²
        unit="µmol/m²",
        label="Tropospheric NO₂",
    ),
    "ch4": Product(
        key="ch4",
        collection="COPERNICUS/S5P/OFFL/L3_CH4",
        band="CH4_column_volume_mixing_ratio_dry_air",
        days=60,  # methane retrievals are sparser, so average longer
        cell=0.05,
        state_cell=0.1,
        scale=1.0,
        unit="ppb",
        label="Column methane",
    ),
}

NODATA = -9999.0


def init_earth_engine() -> Any:
    import ee  # imported lazily so tests don't need the package

    raw = os.environ.get("EE_SERVICE_ACCOUNT_JSON")
    project = os.environ.get("EE_PROJECT")
    if not raw or not project:
        raise RuntimeError("EE_SERVICE_ACCOUNT_JSON and EE_PROJECT must be set")
    raw = decode_key(raw)
    key = json.loads(raw)
    try:
        credentials = ee.ServiceAccountCredentials(key["client_email"], key_data=raw)
        ee.Initialize(credentials, project=project)
    except Exception as exc:  # never let the key text reach logs or manifest.json
        raise RuntimeError(f"Earth Engine rejected the service account ({type(exc).__name__})") from None
    return ee


def decode_key(raw: str) -> str:
    """Accept the key file as JSON text or as base64 of that text, and check it looks real.

    Error messages here must never include the key itself: they end up in manifest.json.
    """
    text = raw.strip()
    if not text.startswith("{"):
        try:
            text = base64.b64decode(text, validate=False).decode("utf-8").strip()
        except Exception:
            raise RuntimeError("EE_SERVICE_ACCOUNT_JSON is neither JSON nor base64 JSON") from None
    try:
        key = json.loads(text)
    except ValueError:
        raise RuntimeError("EE_SERVICE_ACCOUNT_JSON is not valid JSON") from None
    pem = key.get("private_key", "") if isinstance(key, dict) else ""
    if "BEGIN PRIVATE KEY" not in pem or "\u2022" in json.dumps(pem) or "•" in pem:
        raise RuntimeError("EE_SERVICE_ACCOUNT_JSON has a missing or masked private_key; paste the full key file")
    if not key.get("client_email"):
        raise RuntimeError("EE_SERVICE_ACCOUNT_JSON has no client_email")
    return text


def cells_from_samples(
    lons: list[list[float]],
    lats: list[list[float]],
    values: list[list[float]],
    cell: float,
    scale: float,
) -> list[dict[str, Any]]:
    """Turn sampled pixel-centre grids into square polygon features."""
    half = cell / 2
    features: list[dict[str, Any]] = []
    for row_lon, row_lat, row_val in zip(lons, lats, values):
        for lon, lat, val in zip(row_lon, row_lat, row_val):
            if val is None or val == NODATA or val != val:
                continue
            w, e = round(lon - half, 5), round(lon + half, 5)
            s, n = round(lat - half, 5), round(lat + half, 5)
            features.append(
                {
                    "type": "Feature",
                    "geometry": {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]},
                    "properties": {"v": round(val * scale, 2)},
                }
            )
    return features


def percentiles(features: list[dict[str, Any]], qs: tuple[float, ...] = (0.05, 0.5, 0.95)) -> dict[str, float]:
    vals = sorted(f["properties"]["v"] for f in features)
    if not vals:
        return {}
    out = {}
    for q in qs:
        idx = min(len(vals) - 1, max(0, round(q * (len(vals) - 1))))
        out[f"p{int(q * 100)}"] = vals[idx]
    return out


def _sample(ee: Any, mean: Any, bbox: tuple[float, ...], cell: float, scale: float) -> list[dict[str, Any]]:
    region = ee.Geometry.Rectangle(list(bbox), proj="EPSG:4326", geodesic=False)
    grid = ee.Projection("EPSG:4326").scale(cell, cell)
    stack = mean.addBands(ee.Image.pixelLonLat()).reproject(grid)
    props = stack.sampleRectangle(region=region, defaultValue=NODATA).getInfo()["properties"]
    return cells_from_samples(props["longitude"], props["latitude"], props["v"], cell, scale)


def _center(feature: dict[str, Any]) -> tuple[float, float]:
    ring = feature["geometry"]["coordinates"][0]
    return (ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2


def combine(basin: list[dict[str, Any]], state: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Fine cells for the focus box, plus coarse cells elsewhere in Texas (none overlapping the box)."""
    rest = [f for f in state if not in_basin(*_center(f)) and in_texas(*_center(f))]
    return basin + rest


def fetch_product(ee: Any, product: Product, today: date) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    # OFFL products arrive a few days late, so end the window a few days back.
    end = today - timedelta(days=3)
    start = end - timedelta(days=product.days)
    mean = (
        ee.ImageCollection(product.collection)
        .select(product.band)
        .filterDate(start.isoformat(), end.isoformat())
        .filterBounds(ee.Geometry.Rectangle(list(TEXAS_BBOX), proj="EPSG:4326", geodesic=False))
        .mean()
        .rename("v")
    )
    basin = _sample(ee, mean, BBOX, product.cell, product.scale)
    state = _sample(ee, mean, TEXAS_BBOX, product.state_cell, product.scale)
    features = combine(basin, state)
    basin_stats = {f"basin_{k}": v for k, v in percentiles(basin).items()}
    meta = {
        "period_start": start.isoformat(),
        "period_end": end.isoformat(),
        "unit": product.unit,
        "label": product.label,
        "cell_deg": product.cell,
        "state_cell_deg": product.state_cell,
        **percentiles(features),
        **basin_stats,
    }
    return features, meta


def run(key: str, today: date | None = None, ee: Any = None) -> tuple[dict[str, Any], dict[str, Any]]:
    ee = ee or init_earth_engine()
    features, meta = fetch_product(ee, PRODUCTS[key], today or date.today())
    return geojson.feature_collection(features), meta
