from datetime import date

import pytest

from radar import flares, geojson, plumes, trends, tropomi


# ---------- geojson ----------

def test_centroid_of_closed_polygon_ignores_repeated_vertex():
    square = {"type": "Polygon", "coordinates": [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]]}
    assert geojson.centroid(square) == (1.0, 1.0)


def test_centroid_of_point_and_unknown():
    assert geojson.centroid({"type": "Point", "coordinates": [-102.1, 31.9]}) == (-102.1, 31.9)
    assert geojson.centroid({"type": "LineString", "coordinates": [[0, 0], [1, 1]]}) is None


# ---------- plumes ----------

def _plume(pid, lon=-102.2, lat=31.9, quality="good", ts="2026-11-02T17:31:00Z"):
    return {
        "plume_id": pid,
        "geometry_json": {"type": "Point", "coordinates": [lon, lat]},
        "scene_timestamp": ts,
        "emission_auto": 812.4,
        "emission_uncertainty_auto": 120.2,
        "wind_speed_avg_auto": 3.21,
        "instrument": "tan",
        "sector": "1B2",
        "plume_quality": quality,
    }


def test_plumes_drop_bad_duplicates_and_out_of_region():
    items = [
        _plume("a"),
        _plume("a"),  # duplicate
        _plume("b", quality="bad"),
        _plume("c", lon=-90.0),  # outside Texas and the focus box
        _plume("d", ts="2026-12-01T10:00:00Z"),
    ]
    feats = plumes.to_features(items)
    assert [f["properties"]["id"] for f in feats] == ["d", "a"]  # newest first
    p = feats[1]["properties"]
    assert p["emission"] == 812 and p["uncertainty"] == 120
    assert p["instrument"] == "Tanager-1 (satellite)" and p["sector"] == "Oil & gas"
    assert p["date"] == "2026-11-02"


# ---------- flares ----------

FIRMS_CSV = """latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight
31.90000,-102.20000,330.1,0.4,0.4,2026-12-10,814,N,VIIRS,n,2.0NRT,290.0,5.2,N
31.90100,-102.20100,331.1,0.4,0.4,2026-12-11,756,N20,VIIRS,n,2.0NRT,290.0,4.8,N
31.90000,-102.20000,310.0,0.4,0.4,2026-12-11,1930,N,VIIRS,n,2.0NRT,300.0,1.0,D
32.40000,-103.10000,340.0,0.4,0.4,2026-12-11,800,N,VIIRS,h,2.0NRT,295.0,9.0,N
"""


def test_parse_keeps_night_rows_and_pads_time():
    dets = flares.parse_firms_csv(FIRMS_CSV)
    assert len(dets) == 3
    assert dets[0].time == "0814"


def test_parse_raises_on_api_error():
    with pytest.raises(RuntimeError):
        flares.parse_firms_csv("Invalid MAP_KEY.")


def test_cluster_merges_nearby_and_separates_far():
    dets = flares.parse_firms_csv(FIRMS_CSV)
    groups = flares.cluster(dets)
    sizes = sorted(len(g) for g in groups)
    assert sizes == [1, 2]


def test_cluster_chains_single_linkage():
    # three points 400 m apart in a line: ends are 800 m apart but linked via the middle
    base = flares.Detection(31.9, -102.2, "2026-12-10", "0800", "N", 1.0)
    step = 400 / 111_320 / 0.849  # ~400 m of longitude at 31.9°N
    dets = [flares.Detection(31.9, -102.2 + i * step, "2026-12-10", f"08{i}0", "N", 1.0) for i in range(3)]
    assert len(flares.cluster([base] + dets[1:])) == 1


def test_merge_dedupes_and_expires():
    today = date(2026, 12, 20)
    old = flares.Detection(31.9, -102.2, "2026-08-01", "0800", "N", 1.0)  # >90 days
    a = flares.Detection(31.9, -102.2, "2026-12-15", "0800", "N", 1.0)
    merged = flares.merge([old, a], [a], today, 90)
    assert merged == [a]


def test_site_windows_count_distinct_nights():
    today = date(2026, 12, 20)
    dets = [
        flares.Detection(31.9, -102.2, "2026-12-19", "0800", "N", 4.0),
        flares.Detection(31.9, -102.2, "2026-12-19", "0900", "N20", 6.0),  # same night
        flares.Detection(31.9, -102.2, "2026-12-01", "0800", "N", 2.0),
        flares.Detection(31.9, -102.2, "2026-10-15", "0800", "N", 2.0),
    ]
    (feat,) = flares.sites_to_features(flares.cluster(dets), today)
    p = feat["properties"]
    assert (p["n7"], p["n30"], p["n90"]) == (1, 2, 3)
    assert p["frp7"] == 5.0
    assert p["last_seen"] == "2026-12-19" and p["first_seen"] == "2026-10-15"


# ---------- tropomi ----------

def test_grid_masks_outside_texas_and_round_trips():
    # 2 rows (south -> north) x 3 cols near Austin, with one no-data and one missing cell.
    west, south, cell = -97.80, 30.20, 0.05
    rows = [[1.0e-5, 2.0e-5, tropomi.NODATA], [3.0e-5, None, 4.0e-5]]
    masked = tropomi.mask_to_texas(rows, west, south, cell)
    assert masked[0][2] is None and masked[1][1] is None and masked[0][0] == 1.0e-5
    grid = tropomi.encode_grid(masked, west, south, cell, 1e6)
    assert grid["w"] == 3 and grid["h"] == 2 and grid["north"] == 30.3
    back = tropomi.decode_grid(grid)  # north -> south
    assert back[1][2] is None and back[0][1] is None
    assert abs(back[1][0] - 10.0) < 1e-3 and abs(back[0][2] - 40.0) < 1e-3


def test_grid_drops_cells_outside_texas():
    rows = [[1.0e-5]]
    assert tropomi.mask_to_texas(rows, -100.5, 24.9, 0.05) == [[None]]  # Mexico


def test_percentiles():
    assert tropomi.percentiles([float(v) for v in range(101)]) == {"p5": 5.0, "p50": 50.0, "p95": 95.0}
    assert tropomi.percentiles([]) == {}


def test_decode_key_accepts_base64_and_rejects_masked():
    import base64, json as _json
    import pytest
    from radar.tropomi import decode_key

    good = _json.dumps({"client_email": "a@b.iam.gserviceaccount.com", "private_key": "-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n"})
    assert decode_key(good) == good
    assert _json.loads(decode_key(base64.b64encode(good.encode()).decode()))["client_email"].startswith("a@")
    masked = good.replace("MIIE", "\u2022\u2022\u2022\u2022")
    with pytest.raises(RuntimeError) as err:
        decode_key(masked)
    assert "MIIE" not in str(err.value) and "BEGIN" in str(err.value) or "masked" in str(err.value)


def test_safe_error_hides_credentials():
    from radar.run import safe_error

    leak = ValueError("{'type': 'service_account', 'private_key': '-----BEGIN PRIVATE KEY-----abc'}")
    assert "abc" not in safe_error(leak)
    assert safe_error(RuntimeError("FIRMS_MAP_KEY is not set")).startswith("RuntimeError: FIRMS")


# ---------- region ----------

def test_region_keeps_texas_and_focus_box_only():
    from radar import region
    assert region.in_region(-97.74, 30.27)  # Austin
    assert region.in_region(-95.37, 29.76)  # Houston
    assert region.in_region(-103.14, 32.70)  # Hobbs, NM: inside the Permian box
    assert not region.in_region(-106.65, 35.08)  # Albuquerque
    assert not region.in_region(-97.52, 35.47)  # Oklahoma City
    assert not region.in_region(-100.5, 25.0)  # Mexico


def test_hotspots_join_busy_cells_and_name_them():
    from radar import hotspots
    midland = [(-101.95 + i * 0.01, 31.95) for i in range(20)]
    nearby = [(-101.70 + i * 0.01, 31.95) for i in range(10)]  # next cell over: joins the region
    lonely = [(-97.7, 30.3)] * 3  # too few to count
    out = hotspots.find(midland + nearby + lonely, [])
    assert len(out) == 1
    p = out[0]["properties"]
    assert p["name"] == "Midland Basin (Permian)" and p["plumes"] == 30 and p["rank"] == 1


# ---------- operators ----------

def test_operator_matching_counts_live_wells_by_operator():
    from radar import operators as ops
    lon, lat = -102.2, 31.9
    near = lambda m: lon + m / (111_320.0 * 0.8486)  # cos(31.9°)
    wells = {}
    for src, ident, x in [("tx", "00100001", near(100)), ("tx", "00100002", near(200)), ("tx", "00100003", near(300)),
                          ("tx", "00100004", near(900)), ("nm", "APACHE CORPORATION", near(50))]:
        t = ops.tile_key(ops.tile_of(x, lat))
        wells.setdefault(t, []).append([src, ident, x, lat])
    tx = {"00100001": ["DIAMONDBACK E&P LLC", "1", "PRODUCING"], "00100002": ["DIAMONDBACK E&P LLC", "1", "SHUT IN"],
          "00100003": ["OXY USA INC.", "2", "PLUGGED"], "00100004": ["FAR AWAY LLC", "3", "PRODUCING"]}
    n, top = ops.nearby_operators(lon, lat, 500, wells, tx)
    assert n == 3
    assert top[0][:2] == ["DIAMONDBACK E&P LLC", 2] and abs(top[0][2] - 100) <= 2
    assert top[1][0] == "APACHE CORPORATION"


def test_load_tiles_keeps_cached_wells_when_a_few_tiles_fail(tmp_path, monkeypatch):
    from radar import operators as ops
    tiles = [(i, 0) for i in range(8)]
    cache = tmp_path / "tiles.json.gz"
    old = {ops.tile_key(t): {"t": 0, "w": [["tx", f"old{i}", 0, 0]]} for i, t in enumerate(tiles)}
    ops._write_gz(cache, {"tiles": old})
    bad = {ops.tile_key(tiles[0])}

    def fake_tx(s, t):
        if ops.tile_key(t) in bad:
            raise ConnectionError("refused")
        return [["tx", "new", 0, 0]]

    monkeypatch.setattr(ops, "fetch_tx_tile", fake_tx)
    monkeypatch.setattr(ops, "fetch_nm_tile", lambda s, t: [])
    got = ops.load_tiles(set(tiles), now=10**10, cache_path=cache)
    assert got[ops.tile_key(tiles[0])] == [["tx", "old0", 0, 0]]  # stale but kept
    assert got[ops.tile_key(tiles[1])] == [["tx", "new", 0, 0]]


def test_load_tiles_gives_up_when_the_server_is_down(tmp_path, monkeypatch):
    from radar import operators as ops

    def down(s, t):
        raise ConnectionError("refused")

    monkeypatch.setattr(ops, "fetch_tx_tile", down)
    monkeypatch.setattr(ops, "fetch_nm_tile", lambda s, t: [])
    with pytest.raises(RuntimeError):
        ops.load_tiles({(i, 0) for i in range(8)}, now=10**10, cache_path=tmp_path / "t.json.gz")


def test_load_tiles_offline_makes_no_requests(tmp_path, monkeypatch):
    from radar import operators as ops
    cache = tmp_path / "tiles.json.gz"
    ops._write_gz(cache, {"tiles": {ops.tile_key((1, 1)): {"t": 0, "w": [["nm", "X", 0, 0]]}}})
    monkeypatch.setattr(ops, "fetch_tx_tile", lambda s, t: pytest.fail("network call in offline mode"))
    got = ops.load_tiles({(1, 1), (2, 2)}, now=10**10, cache_path=cache, offline=True)
    assert got == {ops.tile_key((1, 1)): [["nm", "X", 0, 0]]}


def test_wellbore_rows_and_latest_file():
    from radar import operators as ops
    rows = ['"06","001","00100043","ANDERSON","G","WILLIAMS  A. C.","16481426","CAYUGA","015896"," 1 ","","84 ENERGY  LLC","856467","Land Well","","7506","202601","","PRODUCING","202601"',
            '"06","001","00199999","ANDERSON","O","X","1","Y","2"," 1 ","","OTHER","1","Land Well","","1","1","","PRODUCING","1"']
    assert ops.parse_wellbore_rows(rows, {"00100043"}) == {"00100043": ["84 ENERGY LLC", "856467", "PRODUCING"]}
    files = [("a", "OG_WELLBORE_EWA_Report.csv"), ("b", "OG_WELLBORE_EWA_Report_2026-11-03.csv"), ("c", "OG_WELLBORE_EWA_Report_2026-12-02.csv")]
    assert ops.latest_wellbore_file(files) == ("c", "OG_WELLBORE_EWA_Report_2026-12-02.csv")
    assert ops.tx_symbol_is_live("Oil Well") and ops.tx_symbol_is_live("Shut-In Gas")
    assert not ops.tx_symbol_is_live("Plugged Oil Well") and not ops.tx_symbol_is_live("Permitted Location")


# ---------- flare backfill ----------
class _Resp:
    def __init__(self, text, status=200):
        self.text, self.status_code = text, status

    def raise_for_status(self):
        if self.status_code >= 400:
            import requests

            raise requests.HTTPError(str(self.status_code))


class _Session:
    """Answers FIRMS dated queries: NRT feeds only know nights from Dec 1, SP knows everything."""

    def __init__(self):
        self.headers, self.urls = {}, []

    def get(self, url, timeout=None):
        self.urls.append(url)
        parts = url.split("/")
        source, start = parts[-4], parts[-1]
        if source.endswith("_NRT") and start < "2026-12-01":
            return _Resp("latitude,longitude,acq_date,acq_time,satellite,frp,daynight\n")
        if source == "VIIRS_NOAA21_SP":
            return _Resp("Invalid source", 400)
        return _Resp(f"latitude,longitude,acq_date,acq_time,satellite,frp,daynight\n31.9,-102.2,{start},0800,N,3.0,N\n31.9,-102.2,{start},1900,N,3.0,D\n")


def test_missing_span_covers_gap_before_earliest_night():
    today = date(2026, 12, 21)
    cached = [flares.Detection(31.9, -102.2, "2026-12-17", "0800", "N", 1.0)]
    assert flares.missing_span(cached, today, 90, 5) == (date(2026, 9, 23), date(2026, 12, 16))
    assert flares.missing_span([], today, 90, 5) == (date(2026, 9, 23), date(2026, 12, 16))
    full = [flares.Detection(31.9, -102.2, "2026-09-23", "0800", "N", 1.0)]
    assert flares.missing_span(full, today, 90, 5) is None


def test_backfill_chunks_falls_back_to_sp_and_skips_failures():
    s = _Session()
    dets, problems = flares.backfill("KEY", date(2026, 11, 21), date(2026, 12, 10), session=s)
    # 2 chunks (10 + 10 days) x 3 satellites, plus SP retries for the empty November NRT answers.
    starts = sorted({u.split("/")[-1] for u in s.urls})
    assert starts == ["2026-11-21", "2026-12-01"]
    assert any("VIIRS_SNPP_SP" in u for u in s.urls)
    assert all("/10/" in u for u in s.urls)
    # Night rows only; NOAA-21 SP failing is reported, not raised.
    assert all(d.date in ("2026-11-21", "2026-12-01") for d in dets)
    assert len(dets) == 2 * 2 + 1  # Nov: SNPP+NOAA20 via SP (NOAA21 SP fails); Dec: all three NRT -> 2 + 3
    assert any("VIIRS_NOAA21_SP" in p for p in problems)


# ---------- trends ----------
def test_nightly_flares_count_sites_per_night_by_region():
    dets = [
        flares.Detection(31.9, -102.2, "2026-12-10", "0800", "N", 1.0),  # Permian site
        flares.Detection(31.9, -102.2, "2026-12-10", "0900", "N20", 1.0),  # same site, same night
        flares.Detection(31.9, -102.2, "2026-12-11", "0800", "N", 1.0),
        flares.Detection(29.7, -95.1, "2026-12-10", "0800", "N", 1.0),  # Houston, outside the basin
    ]
    n = trends.nightly_flares(dets, date(2026, 12, 21))
    assert n["2026-12-10"] == {"texas": 2, "permian": 1}
    assert n["2026-12-11"] == {"texas": 1, "permian": 1}


def test_merge_nights_keeps_history_and_prefers_fresh():
    today = date(2026, 12, 21)
    prev = [{"date": "2026-08-01", "texas": 5, "permian": 2}, {"date": "2026-12-10", "texas": 1, "permian": 0}]
    fresh = {"2026-12-10": {"texas": 9, "permian": 4}, "2026-12-20": {"texas": 3, "permian": 1}}
    rows = trends.merge_nights(prev, fresh, today, 90)
    assert [r["date"] for r in rows] == ["2026-08-01", "2026-12-10"]  # 12-20 is too recent
    assert rows[1]["texas"] == 9


def test_plume_quarters_split_platforms_and_fill_gaps():
    def f(d, inst, lon=-102.2, lat=31.9, e=100):
        return {"geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": {"date": d, "instrument": inst, "emission": e}}
    q = trends.plume_quarters([f("2024-01-05", "Tanager-1 (satellite)"), f("2024-02-01", "GAO (aircraft)", e=300), f("2024-10-01", "EMIT (ISS)", lon=-95.1, lat=29.7)])
    assert [r["quarter"] for r in q] == ["2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4"]
    assert q[0] == {"quarter": "2024-Q1", "satellite": 1, "aircraft": 1, "permian": 2, "median_kg_h": 200}
    assert q[1]["satellite"] == 0 and q[1]["median_kg_h"] is None
    assert q[3]["permian"] == 0


def test_quakes_parse_keeps_texas_events_and_slims_props():
    from radar import quakes
    ms = 1700000000000
    data = {"features": [
        {"id": "tx1", "properties": {"mag": 4.24, "time": ms, "place": "20 km W of Pecos, Texas", "net": "tx"},
         "geometry": {"coordinates": [-103.7, 31.4, 6.2]}},
        {"id": "tx1", "properties": {"mag": 4.24, "time": ms}, "geometry": {"coordinates": [-103.7, 31.4, 6.2]}},
        {"id": "ok1", "properties": {"mag": 3.0, "time": ms}, "geometry": {"coordinates": [-97.5, 36.0, 5]}},
        {"id": "nomag", "properties": {"mag": None, "time": ms}, "geometry": {"coordinates": [-102.0, 31.9, 5]}},
    ]}
    fc = quakes.parse(data)
    assert [f["properties"]["id"] for f in fc["features"]] == ["tx1"]
    p = fc["features"][0]["properties"]
    assert p["mag"] == 4.2 and p["depth_km"] == 6.2 and p["date"] == "2023-11-14" and p["net"] == "tx"
    rows = quakes.by_year(fc)
    assert rows == [{"year": 2023, "texas": 1, "permian": 1, "permian_m4": 1}]
    q = quakes.params(date(2026, 12, 20))
    assert q["minmagnitude"] == 2.0 and q["endtime"] == "2026-12-20" and q["format"] == "geojson"


def test_disposal_points_dedupe_region_and_freshness():
    from datetime import datetime, timedelta, timezone
    from radar import disposal
    feats = [{"geometry": {"x": -103.12345, "y": 31.54321}}, {"geometry": {"x": -103.12346, "y": 31.54322}},
             {"geometry": {"x": -97.5, "y": 36.0}}, {"geometry": {}}]
    assert disposal.points(feats) == [[-103.1235, 31.5432]]
    now = datetime(2026, 12, 20, tzinfo=timezone.utc)
    recent = {"generated": (now - timedelta(days=2)).isoformat(), "points": [[1, 2]]}
    old = {"generated": (now - timedelta(days=9)).isoformat(), "points": [[1, 2]]}
    assert disposal.is_fresh(recent, now) and not disposal.is_fresh(old, now)
    assert not disposal.is_fresh({"generated": now.isoformat(), "points": []}, now)
