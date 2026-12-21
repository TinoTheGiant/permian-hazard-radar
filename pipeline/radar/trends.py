"""Trends over time.

* Flares: how many flare sites burned each night, across Texas and in the Permian.
  Built from the cached night detections (the last 90 days) and merged into the
  previous trends file, so the series keeps growing past the cache window.
* Plumes: methane plume detections per quarter since 2019, split by satellite vs
  aircraft. These counts mostly follow when and where instruments flew, so the
  site shows them as observation history, not as an emissions trend.
"""
from __future__ import annotations

from datetime import date, timedelta
from statistics import median
from typing import Any, Iterable

from . import flares
from .region import in_basin

KEEP_NIGHTS = 3 * 366
SATELLITES = ("Tanager", "EMIT")


def nightly_flares(detections: list[flares.Detection], today: date) -> dict[str, dict[str, int]]:
    """{night: {"texas": n, "permian": n}}, counting distinct clustered sites per night."""
    out: dict[str, dict[str, int]] = {}
    for group in flares.cluster(detections):
        lat = sum(d.lat for d in group) / len(group)
        lon = sum(d.lon for d in group) / len(group)
        basin = in_basin(lon, lat)
        for night in {d.date for d in group}:
            row = out.setdefault(night, {"texas": 0, "permian": 0})
            row["texas"] += 1
            row["permian"] += int(basin)
    # Nights inside the window with no detections at all are real zeros only if the
    # cache covers them; leave gaps out rather than guess.
    return out


def merge_nights(previous: Iterable[dict[str, Any]], fresh: dict[str, dict[str, int]], today: date, window_days: int) -> list[dict[str, Any]]:
    """Fresh counts win for nights the cache covers; older nights come from the
    previous file. Drops anything older than KEEP_NIGHTS and anything in the future."""
    window_start = (today - timedelta(days=window_days - 1)).isoformat()
    oldest = (today - timedelta(days=KEEP_NIGHTS)).isoformat()
    rows = {r["date"]: {"texas": r["texas"], "permian": r["permian"]} for r in previous if oldest <= r["date"] < window_start}
    # The latest night can still be arriving (overpasses land after midnight UTC), so stop
    # two days back.
    last = (today - timedelta(days=2)).isoformat()
    rows.update({k: v for k, v in fresh.items() if oldest <= k <= last})
    return [{"date": k, **rows[k]} for k in sorted(rows)]


def quarter(d: str) -> str:
    y, m = int(d[:4]), int(d[5:7])
    return f"{y}-Q{(m - 1) // 3 + 1}"


def plume_quarters(features: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_q: dict[str, dict[str, Any]] = {}
    for f in features:
        p = f["properties"]
        if not p.get("date"):
            continue
        q = by_q.setdefault(quarter(p["date"]), {"satellite": 0, "aircraft": 0, "permian": 0, "rates": []})
        sat = any(s in (p.get("instrument") or "") for s in SATELLITES)
        q["satellite" if sat else "aircraft"] += 1
        lon, lat = f["geometry"]["coordinates"][:2]
        q["permian"] += int(in_basin(lon, lat))
        if isinstance(p.get("emission"), (int, float)):
            q["rates"].append(p["emission"])
    if not by_q:
        return []
    # Fill empty quarters between the first and last so the chart shows the gaps.
    keys = sorted(by_q)
    y, n = int(keys[0][:4]), int(keys[0][-1])
    out = []
    while True:
        k = f"{y}-Q{n}"
        q = by_q.get(k, {"satellite": 0, "aircraft": 0, "permian": 0, "rates": []})
        out.append({"quarter": k, "satellite": q["satellite"], "aircraft": q["aircraft"], "permian": q["permian"],
                    "median_kg_h": round(median(q["rates"])) if q["rates"] else None})
        if k == keys[-1]:
            break
        n += 1
        if n == 5:
            y, n = y + 1, 1
    return out


def run(plumes_fc: dict[str, Any], previous: dict[str, Any] | None, today: date | None = None, window_days: int = 90) -> tuple[dict[str, Any], dict[str, Any]]:
    today = today or date.today()
    detections = flares.load_cache()
    nights = merge_nights((previous or {}).get("flares_nightly", []), nightly_flares(detections, today), today, window_days)
    quarters = plume_quarters(plumes_fc.get("features", []))
    data = {"generated": today.isoformat(), "flares_nightly": nights, "plumes_quarterly": quarters}
    meta = {"count": len(nights), "nights": len(nights), "quarters": len(quarters),
            "first_night": nights[0]["date"] if nights else None, "last_night": nights[-1]["date"] if nights else None}
    return data, meta
