"""Which operators run the wells near each plume and flare.

This is context, not attribution. A plume or flare detected near a well pad is
often from that pad, but it can also come from a pipeline, a compressor
station or a neighbour's pad. The site says "wells nearby are operated by",
never "caused by".

Sources (both public, no key):
  Texas   Railroad Commission GIS well locations (by API number), joined to the
          RRC monthly wellbore file for the current operator of each API.
  New     Oil Conservation Division well layer, which carries the operator.
  Mexico

To stay light on the state servers we only look up wells in small tiles
around detections, and cache them (tiles for 30 days, Texas operators until
the RRC publishes a new monthly file).
"""

from __future__ import annotations

import csv
import gzip
import json
import math
import re
import sys
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

import requests

from .config import CACHE_DIR, USER_AGENT

TILE = 0.02  # degrees
PLUME_RADIUS_M = 500.0
FLARE_RADIUS_M = 750.0
TILE_MAX_AGE_DAYS = 30
TOP_N = 3

TX_WELLS_URL = "https://gis.rrc.texas.gov/server/rest/services/rrc_public/RRC_Public_Viewer_Srvs/MapServer/1/query"
NM_WELLS_URL = "https://mercator.env.nm.gov/server/rest/services/emnrd/ocd_wells/MapServer/{layer}/query"
NM_LAYERS = (0, 1)  # oil, gas
MFT = "https://mft.rrc.texas.gov"
TX_WELLBORE_LINK = "650649b7-e019-4d77-a8e0-d118d6455381"  # OG_WELLBORE_EWA_Report_YYYY-MM-DD.csv

TILE_CACHE = CACHE_DIR / "well_tiles.json.gz"
TX_OPS_CACHE = CACHE_DIR / "tx_operators.json.gz"

# RRC map symbols: keep producing, shut-in, injection, storage and service
# wells; drop plugged, dry, cancelled, merely permitted and test holes.
TX_DEAD_SYMBOL_WORDS = ("Plugged", "Canceled", "Dry Hole", "Permitted", "Core Test", "Geothermal", "Observation", "Water Supply")
TX_DEAD_STATUS = ("PLUGGED", "CANCEL", "DRY")
# NM status codes come truncated to four letters: Acti, New, Temp, Zone stay.
NM_DEAD_STATUS = ("canc", "dry", "neve", "plug", "recl")


def tx_symbol_is_live(symbol: str | None) -> bool:
    return bool(symbol) and not any(w in symbol for w in TX_DEAD_SYMBOL_WORDS)


NM_WEST, NM_EAST_EDGE = -109.1, -103.0  # the TX/NM line sits at about -103.06


# ---------- geometry ----------

def meters_between(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    kx = 111_320.0 * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot((lon2 - lon1) * kx, (lat2 - lat1) * 110_574.0)


def tile_of(lon: float, lat: float) -> tuple[int, int]:
    return math.floor(lon / TILE), math.floor(lat / TILE)


def tiles_around(points: Iterable[tuple[float, float]], radius_m: float) -> set[tuple[int, int]]:
    out: set[tuple[int, int]] = set()
    for lon, lat in points:
        dlat = radius_m / 110_574.0
        dlon = radius_m / (111_320.0 * math.cos(math.radians(lat)))
        x0, y0 = tile_of(lon - dlon, lat - dlat)
        x1, y1 = tile_of(lon + dlon, lat + dlat)
        out.update((x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1))
    return out


def tile_key(t: tuple[int, int]) -> str:
    return f"{t[0]},{t[1]}"


def tile_bbox(t: tuple[int, int]) -> tuple[float, float, float, float]:
    return (round(t[0] * TILE, 4), round(t[1] * TILE, 4), round((t[0] + 1) * TILE, 4), round((t[1] + 1) * TILE, 4))


# ---------- well lookups ----------

def _session() -> requests.Session:
    s = requests.Session()
    s.headers["User-Agent"] = USER_AGENT
    return s


def _query(s: requests.Session, url: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Page through an ArcGIS layer query; returns GeoJSON-ish features."""
    out: list[dict[str, Any]] = []
    offset = 0
    while True:
        p = {**params, "resultOffset": offset, "resultRecordCount": 1000, "f": "json", "outSR": 4326}
        for attempt in range(4):
            try:
                r = s.get(url, params=p, timeout=60)
                r.raise_for_status()
                data = r.json()
                if "error" in data:
                    raise RuntimeError(str(data["error"])[:200])
                break
            except Exception:
                if attempt == 3:
                    raise
                time.sleep(2 * (attempt + 1))
        feats = data.get("features") or []
        out.extend(feats)
        if len(feats) < 1000 and not data.get("exceededTransferLimit"):
            return out
        offset += len(feats)


def _envelope(t: tuple[int, int]) -> dict[str, Any]:
    w, s_, e, n = tile_bbox(t)
    return {"geometry": f"{w},{s_},{e},{n}", "geometryType": "esriGeometryEnvelope", "inSR": 4326,
            "spatialRel": "esriSpatialRelIntersects", "where": "1=1"}


def fetch_tx_tile(s: requests.Session, t: tuple[int, int]) -> list[list[Any]]:
    feats = _query(s, TX_WELLS_URL, {**_envelope(t), "outFields": "API,GIS_SYMBOL_DESCRIPTION", "returnGeometry": "true"})
    wells = []
    for f in feats:
        a, g = f.get("attributes") or {}, f.get("geometry") or {}
        api = (a.get("API") or "").strip()
        if len(api) != 8 or not tx_symbol_is_live(a.get("GIS_SYMBOL_DESCRIPTION")) or "x" not in g:
            continue
        wells.append(["tx", api, round(g["x"], 5), round(g["y"], 5)])
    return wells


def fetch_nm_tile(s: requests.Session, t: tuple[int, int]) -> list[list[Any]]:
    w, _, e, _ = tile_bbox(t)
    if e < NM_WEST or w > NM_EAST_EDGE:
        return []
    wells = []
    for layer in NM_LAYERS:
        feats = _query(s, NM_WELLS_URL.format(layer=layer), {**_envelope(t), "outFields": "API,ogrid_name,status", "returnGeometry": "true"})
        for f in feats:
            a, g = f.get("attributes") or {}, f.get("geometry") or {}
            status = (a.get("status") or "").strip().lower()
            if "x" not in g or status.startswith(NM_DEAD_STATUS) or not a.get("ogrid_name"):
                continue
            wells.append(["nm", clean_name(a["ogrid_name"]), round(g["x"], 5), round(g["y"], 5)])
    return wells


def load_tiles(needed: set[tuple[int, int]], now: float, cache_path: Path = TILE_CACHE, offline: bool = False) -> dict[str, list[list[Any]]]:
    cache: dict[str, Any] = _read_gz(cache_path) or {}
    tiles: dict[str, Any] = cache.get("tiles", {})
    max_age = TILE_MAX_AGE_DAYS * 86400
    todo = [] if offline else [t for t in needed if tile_key(t) not in tiles or now - tiles[tile_key(t)]["t"] > max_age]
    if todo:
        s = _session()

        def fetch(t: tuple[int, int]) -> tuple[str, list[list[Any]] | None]:
            # One slow or refused tile must not sink the whole run: keep its old
            # cached wells (if any) and try it again next time.
            try:
                return tile_key(t), fetch_tx_tile(s, t) + fetch_nm_tile(s, t)
            except Exception as exc:  # noqa: BLE001
                print(f"[operators] tile {tile_key(t)} failed: {type(exc).__name__}", file=sys.stderr)
                return tile_key(t), None

        failed = 0
        with ThreadPoolExecutor(max_workers=4) as pool:
            for key, wells in pool.map(fetch, todo):
                if wells is None:
                    failed += 1
                    continue
                tiles[key] = {"t": int(now), "w": wells}
        # Give up only if the well server is clearly down, not for a few bad tiles.
        if todo and failed > max(3, len(todo) // 4):
            raise RuntimeError(f"{failed} of {len(todo)} well tiles failed to load")
        if failed:
            print(f"[operators] {failed} of {len(todo)} tiles failed; using cached wells where available", file=sys.stderr)
    # Keep only tiles still near a detection so the cache doesn't grow forever.
    keep = {tile_key(t) for t in needed}
    tiles = {k: v for k, v in tiles.items() if k in keep}
    if not offline:
        _write_gz(cache_path, {"tiles": tiles})
    print(f"[operators] {len(needed)} tiles, {len(todo)} fetched")
    return {k: v["w"] for k, v in tiles.items()}


# ---------- Texas operators by API ----------

def clean_name(name: str) -> str:
    return re.sub(r"\s+", " ", name).strip().rstrip(",")


def _mft_listing(s: requests.Session, link: str) -> tuple[list[tuple[str, str]], str, str]:
    r = s.get(f"{MFT}/link/{link}", timeout=60)
    r.raise_for_status()
    html = r.text
    files = [(cid, name.strip()) for cid, name in re.findall(r'<a id="(fileTable:\d+:[^"]+)"[^>]*>([^<]+)</a>', html)]
    form = re.search(r'<form id="fileList"[^>]*action="([^"]+)"', html)
    vs = re.search(r'name="javax.faces.ViewState"[^>]*value="([^"]+)"', html)
    if not files or not vs:
        raise RuntimeError("RRC download page changed: no file list")
    return files, (form.group(1) if form else "/webclient/godrive/PublicGoDrive.xhtml"), vs.group(1)


def latest_wellbore_file(files: list[tuple[str, str]]) -> tuple[str, str]:
    dated = [(name, cid) for cid, name in files if re.fullmatch(r"OG_WELLBORE_EWA_Report_\d{4}-\d{2}-\d{2}\.csv", name)]
    if not dated:
        raise RuntimeError("no dated wellbore file on the RRC download page")
    name, cid = max(dated)
    return cid, name


def parse_wellbore_rows(lines: Iterable[str], wanted: set[str]) -> dict[str, list[str]]:
    """Columns (no header): 2 = 8-digit API, 11 = operator name, 12 = operator number, 18 = well status."""
    out: dict[str, list[str]] = {}
    for row in csv.reader(lines):
        if len(row) < 19:
            continue
        api = row[2].strip()
        if api in wanted:
            out[api] = [clean_name(row[11]), row[12].strip(), row[18].strip()]
    return out


def load_tx_operators(wanted: set[str], cache_path: Path = TX_OPS_CACHE) -> tuple[dict[str, list[str]], str]:
    cache = _read_gz(cache_path) or {}
    ops: dict[str, list[str]] = cache.get("ops", {})
    source = cache.get("source", "")
    s = _session()
    files, action, vs = _mft_listing(s, TX_WELLBORE_LINK)
    cid, latest = latest_wellbore_file(files)
    missing = wanted - set(ops)
    if latest == source and not missing:
        return ops, source
    if latest == source and missing and cache.get("misses_checked") and missing <= set(cache["misses_checked"]):
        return ops, source  # those APIs aren't in this month's file; wait for the next one
    print(f"[operators] downloading {latest} for {len(wanted)} Texas wells")
    r = s.post(MFT + action, data={"fileList_SUBMIT": "1", "fileTable_selection": "", cid: cid, "javax.faces.ViewState": vs},
               stream=True, timeout=600)
    r.raise_for_status()
    if "html" in (r.headers.get("content-type") or ""):
        raise RuntimeError("RRC download returned a web page instead of the file")
    tmp = CACHE_DIR / "wellbore.csv.part"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    try:
        with tmp.open("wb") as fh:
            for chunk in r.iter_content(1 << 20):
                fh.write(chunk)
        with tmp.open(encoding="latin-1", newline="") as fh:
            found = parse_wellbore_rows(fh, wanted)
    finally:
        tmp.unlink(missing_ok=True)
    still_missing = sorted(wanted - set(found))
    _write_gz(cache_path, {"source": latest, "ops": found, "misses_checked": still_missing})
    return found, latest


# ---------- matching ----------

def nearby_operators(lon: float, lat: float, radius_m: float, wells_by_tile: dict[str, list[list[Any]]],
                     tx_ops: dict[str, list[str]]) -> tuple[int, list[list[Any]]]:
    """Return (live wells within radius, top operators as [name, wells, nearest_m])."""
    per_op: dict[str, list[float]] = defaultdict(list)
    count = 0
    for t in tiles_around([(lon, lat)], radius_m):
        for src, ident, wx, wy in wells_by_tile.get(tile_key(t), []):
            d = meters_between(lon, lat, wx, wy)
            if d > radius_m:
                continue
            if src == "tx":
                rec = tx_ops.get(ident)
                if not rec or any(x in rec[2].upper() for x in TX_DEAD_STATUS):
                    continue
                name = rec[0]
            else:
                name = ident
            if not name:
                continue
            count += 1
            per_op[name].append(d)
    ranked = sorted(per_op.items(), key=lambda kv: (-len(kv[1]), min(kv[1])))
    return count, [[name, len(ds), int(round(min(ds)))] for name, ds in ranked[:TOP_N]]


def annotate(collection: dict[str, Any], radius_m: float, wells_by_tile: dict[str, list[list[Any]]],
             tx_ops: dict[str, list[str]]) -> int:
    matched = 0
    for f in collection.get("features", []):
        lon, lat = f["geometry"]["coordinates"][:2]
        n, ops = nearby_operators(lon, lat, radius_m, wells_by_tile, tx_ops)
        f["properties"]["wells"] = n
        f["properties"]["ops"] = ops
        matched += bool(ops)
    return matched


def run(plumes: dict[str, Any], flares: dict[str, Any], now: float | None = None, offline: bool = False) -> dict[str, Any]:
    """offline=True matches against cached wells and operators only (no network)."""
    now = now or time.time()
    p_pts = [tuple(f["geometry"]["coordinates"][:2]) for f in plumes.get("features", [])]
    f_pts = [tuple(f["geometry"]["coordinates"][:2]) for f in flares.get("features", [])]
    needed = tiles_around(p_pts, PLUME_RADIUS_M) | tiles_around(f_pts, FLARE_RADIUS_M)
    wells_by_tile = load_tiles(needed, now, offline=offline)
    wanted = {w[1] for ws in wells_by_tile.values() for w in ws if w[0] == "tx"}
    cached = _read_gz(TX_OPS_CACHE) or {}
    if offline:
        tx_ops, source = cached.get("ops", {}), cached.get("source", "")
    else:
        try:
            tx_ops, source = load_tx_operators(wanted)
        except Exception as exc:  # noqa: BLE001
            if not cached.get("ops"):
                raise
            print(f"[operators] operator list refresh failed ({type(exc).__name__}); using cached list", file=sys.stderr)
            tx_ops, source = cached["ops"], cached.get("source", "")
    mp = annotate(plumes, PLUME_RADIUS_M, wells_by_tile, tx_ops)
    mf = annotate(flares, FLARE_RADIUS_M, wells_by_tile, tx_ops)
    return {
        "plumes_matched": mp,
        "flares_matched": mf,
        "plume_radius_m": PLUME_RADIUS_M,
        "flare_radius_m": FLARE_RADIUS_M,
        "tx_source": source,
        "updated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
    }


# ---------- cache helpers ----------

def _read_gz(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def _write_gz(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # mtime=0 keeps the bytes stable so unchanged caches don't create commits
    with open(path, "wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as gz:
        gz.write(json.dumps(data, separators=(",", ":"), sort_keys=True).encode("utf-8"))
