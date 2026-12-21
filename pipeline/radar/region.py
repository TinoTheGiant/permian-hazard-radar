"""Which points belong on the map: the Permian focus box, plus anywhere in Texas."""

from __future__ import annotations

import json
from functools import lru_cache

from .config import BBOX, TEXAS_OUTLINE


@lru_cache(maxsize=1)
def texas_rings() -> list[list[tuple[float, float]]]:
    geom = json.loads(TEXAS_OUTLINE.read_text())["features"][0]["geometry"]
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return [[(x, y) for x, y in ring] for poly in polys for ring in poly]


def _in_ring(lon: float, lat: float, ring: list[tuple[float, float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def in_basin(lon: float, lat: float) -> bool:
    west, south, east, north = BBOX
    return west <= lon <= east and south <= lat <= north


def in_texas(lon: float, lat: float) -> bool:
    inside = False
    for ring in texas_rings():  # even-odd across rings handles holes too
        if _in_ring(lon, lat, ring):
            inside = not inside
    return inside


def in_region(lon: float, lat: float) -> bool:
    return in_basin(lon, lat) or in_texas(lon, lat)
