"""Regional methane and NO2 averages from Sentinel-5P TROPOMI via Earth Engine.

TROPOMI pixels are several kilometres across, so this layer shows *where* the
air is enriched, not which facility is responsible. We average recent days to
fill gaps from clouds, resample onto one regular grid covering all of Texas,
and export it as a compact quantised raster (see ``encode_grid``) that the
site paints into an image. Cells outside Texas are left empty.

Needs a Google Earth Engine service account (free for non-commercial use):
  EE_SERVICE_ACCOUNT_JSON  the key file's JSON text
  EE_PROJECT               the Google Cloud project registered with Earth Engine
"""

from __future__ import annotations

import base64
import json
import os
import struct
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from .config import BBOX, TEXAS_BBOX
from .region import in_basin, in_texas


@dataclass(frozen=True)
class Product:
    key: str
    collection: str
    band: str
    days: int  # averaging window
    cell: float  # grid size in degrees, statewide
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


def mask_to_texas(rows: list[list[float]], west: float, south: float, cell: float) -> list[list[float | None]]:
    """Blank cells whose centre is outside Texas (and outside the Permian focus box) or has no data.

    ``rows`` run south to north and west to east, as Earth Engine's sampleRectangle returns them.
    """
    out: list[list[float | None]] = []
    for r, row in enumerate(rows):
        lat = south + (r + 0.5) * cell
        line: list[float | None] = []
        for c, val in enumerate(row):
            lon = west + (c + 0.5) * cell
            ok = val is not None and val != NODATA and val == val and (in_texas(lon, lat) or in_basin(lon, lat))
            line.append(val if ok else None)
        out.append(line)
    return out


def encode_grid(rows: list[list[float | None]], west: float, south: float, cell: float, scale: float) -> dict[str, Any]:
    """Pack a grid as uint16 little-endian, base64. 0 means no data; q>0 means lo + (q-1)*step.

    Rows are stored north to south so the browser can paint them top-down.
    """
    vals = [v * scale for row in rows for v in row if v is not None]
    if not vals:
        return {"west": west, "south": south, "cell": cell, "w": 0, "h": 0, "lo": 0, "step": 1, "data": ""}
    lo, hi = min(vals), max(vals)
    step = (hi - lo) / 65534 or 1.0
    buf = bytearray()
    for row in reversed(rows):
        for v in row:
            q = 0 if v is None else 1 + int(round((v * scale - lo) / step))
            buf += struct.pack("<H", q)
    h = len(rows)
    w = len(rows[0]) if rows else 0
    return {
        "west": west,
        "south": south,
        "north": round(south + h * cell, 6),
        "east": round(west + w * cell, 6),
        "cell": cell,
        "w": w,
        "h": h,
        "lo": lo,
        "step": step,
        "data": base64.b64encode(bytes(buf)).decode("ascii"),
    }


def decode_grid(grid: dict[str, Any]) -> list[list[float | None]]:
    """Inverse of encode_grid (north-to-south rows), for tests and stats."""
    raw = base64.b64decode(grid["data"])
    w, h = grid["w"], grid["h"]
    qs = struct.unpack(f"<{w * h}H", raw)
    return [[None if q == 0 else grid["lo"] + (q - 1) * grid["step"] for q in qs[r * w : (r + 1) * w]] for r in range(h)]


def percentiles(vals: list[float], qs: tuple[float, ...] = (0.05, 0.5, 0.95)) -> dict[str, float]:
    vals = sorted(vals)
    if not vals:
        return {}
    out = {}
    for q in qs:
        idx = min(len(vals) - 1, max(0, round(q * (len(vals) - 1))))
        out[f"p{int(q * 100)}"] = round(vals[idx], 2)
    return out


def grid_values(rows: list[list[float | None]], west: float, south: float, cell: float, scale: float, box: tuple[float, ...] | None = None) -> list[float]:
    out = []
    for r, row in enumerate(rows):
        lat = south + (r + 0.5) * cell
        for c, v in enumerate(row):
            if v is None:
                continue
            if box is not None:
                lon = west + (c + 0.5) * cell
                if not (box[0] <= lon <= box[2] and box[1] <= lat <= box[3]):
                    continue
            out.append(v * scale)
    return out


def _sample(ee: Any, mean: Any, bbox: tuple[float, ...], cell: float) -> list[list[float]]:
    region = ee.Geometry.Rectangle(list(bbox), proj="EPSG:4326", geodesic=False)
    grid = ee.Projection("EPSG:4326").scale(cell, cell)
    props = mean.reproject(grid).sampleRectangle(region=region, defaultValue=NODATA).getInfo()["properties"]
    return props["v"]  # rows south -> north


def fetch_product(ee: Any, product: Product, today: date) -> tuple[dict[str, Any], dict[str, Any]]:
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
    west, south = TEXAS_BBOX[0], TEXAS_BBOX[1]
    rows = mask_to_texas(_sample(ee, mean, TEXAS_BBOX, product.cell), west, south, product.cell)
    grid = encode_grid(rows, west, south, product.cell, product.scale)
    vals = grid_values(rows, west, south, product.cell, product.scale)
    basin = grid_values(rows, west, south, product.cell, product.scale, BBOX)
    meta = {
        "period_start": start.isoformat(),
        "period_end": end.isoformat(),
        "unit": product.unit,
        "label": product.label,
        "cell_deg": product.cell,
        "format": "grid",
        "count": len(vals),
        **percentiles(vals),
        **{f"basin_{k}": v for k, v in percentiles(basin).items()},
    }
    return grid, meta


def run(key: str, today: date | None = None, ee: Any = None) -> tuple[dict[str, Any], dict[str, Any]]:
    ee = ee or init_earth_engine()
    return fetch_product(ee, PRODUCTS[key], today or date.today())
