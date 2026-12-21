"""Shared settings for the data pipeline."""

from __future__ import annotations

from pathlib import Path

# Study region: the Midland-Odessa core of the Permian Basin, as
# (west, south, east, north) in WGS 84 degrees. The edges are multiples of
# 0.025 so the TROPOMI grids line up with them exactly.
BBOX: tuple[float, float, float, float] = (-104.2, 30.8, -100.8, 33.4)

# Statewide context: everything inside Texas is fetched too, at a coarser grid
# for the TROPOMI layers. Edges are multiples of 0.1 so the grid lines up.
TEXAS_BBOX: tuple[float, float, float, float] = (-106.7, 25.8, -93.5, 36.6)
TEXAS_OUTLINE = Path(__file__).resolve().parent / "texas.geojson"

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_DATA = REPO_ROOT / "public" / "data"
CACHE_DIR = REPO_ROOT / "data" / "cache"

# How far back the rolling flare history reaches, in days.
FLARE_HISTORY_DAYS = 90
# Time windows the site lets you switch between, in days.
WINDOWS = (7, 30, 90)

USER_AGENT = "permian-hazard-radar/0.1 (+https://github.com/)"
