"""Export only public map layers and derived statistics from a local demo database."""

import json
import math
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

OUT = Path(__file__).resolve().parents[1] / "frontend/build/snapshot"


def read(path, **query):
    url = "http://127.0.0.1:5173/api/v1/" + path + "?" + urlencode(query)
    with urlopen(url, timeout=120) as response:
        return json.load(response)


def save(name, value):
    (OUT / (name + ".json")).write_text(
        json.dumps(value, separators=(",", ":"), allow_nan=False), "utf8"
    )


def distance(a, b):
    lat, lon = math.radians(a["lat"] - b["lat"]), math.radians(a["lon"] - b["lon"])
    h = (
        math.sin(lat / 2) ** 2
        + math.cos(math.radians(a["lat"]))
        * math.cos(math.radians(b["lat"]))
        * math.sin(lon / 2) ** 2
    )
    return 12742000 * math.asin(math.sqrt(h))


def presets():
    from app.crowd import BenchmarkDemo, Simulation, benchmark_demo, simulate

    configs = [
        (30, 2, 10, "clustered", 10, 36, 0.35),
        (10, 2, 7, "uniform", 10, 25, 0.2),
        (35, 2, 10, "clustered", 10, 36, 0.45),
        (75, 3, 7, "clustered", 5, 49, 0.35),
    ]
    save(
        "defaults",
        [benchmark_demo(BenchmarkDemo())]
        + [
            simulate(
                Simulation(
                    devices=n,
                    visits_per_day=v,
                    days=d,
                    distribution=pattern,
                    minutes=m,
                    stations=s,
                    repeat_probability=prob,
                )
            )
            for n, v, d, pattern, m, s, prob in configs
        ],
    )


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    presets()
    sites = {}
    for key in ("pbo_h2o", "dryad_field", "dryad_model", "zenodo_nmri"):
        data = read("sites", prefix=key, limit=500)
        sites[key] = {
            "count": data["count"],
            "sites": [{k: s[k] for k in ("lat", "lon", "id")} for s in data["sites"]]
            if key in ("pbo_h2o", "dryad_field")
            else [],
        }
    fires = {}
    for key in ("firms", "calfire"):
        data = read("fires", source=key, limit=600)
        rows = []
        for f in data["records"]:
            assert f["source"] == key
            rows.append(
                {
                    "id": len(rows),
                    "lat": f["lat"],
                    "lon": f["lon"],
                    "time": f["time"],
                    "quality": f["quality"],
                    "metadata": {
                        k: f["metadata"].get(k) for k in ("name", "confidence")
                    },
                }
            )
        fires[key] = {"count": data["count"], "records": rows}
    sources = read("sources")
    status = {
        k: {field: v.get(field) for field in ("status", "latest_timestamp", "ingested")}
        for k, v in read("sources/status").items()
        if k in (*sites, *fires)
    }
    save(
        "network",
        {
            "sites": sites,
            "fires": fires,
            "sources": [{"id": s["id"], "mode": s["mode"]} for s in sources],
            "status": status,
        },
    )
    for station in sites["pbo_h2o"]["sites"]:
        sid = station["id"]
        assert sid.startswith("pbo_h2o:") and sid.split(":")[1].isalnum()
        table = {}
        cache = {}
        for radius in (1000, 2000, 5000, 10000, 15000):
            nearby = tuple(
                s["id"]
                for s in sites["dryad_field"]["sites"]
                if distance(station, s) <= radius
            )
            if not nearby:
                continue
            for species in (
                "chamise",
                "chamise_old_growth",
                "sage_black",
                "ceanothus_bigpod",
            ):
                for hours in (12, 24, 48, 72):
                    key = (nearby, species, hours)
                    ref = f"{radius}/{species}/{hours}"
                    if key in cache:
                        table[ref] = cache[key]
                        continue
                    r = read(
                        "analysis/nmri-lfmc",
                        site_id=sid,
                        species=species,
                        max_distance_m=radius,
                        max_hours=hours,
                        allow_unknown="true",
                        indicator_sources="pbo_h2o",
                        lfmc_sources="dryad_field",
                    )
                    summary = {
                        k: r[k]
                        for k in (
                            "status",
                            "matched_count",
                            "latest_matched_sample",
                            "stats",
                            "seasonal",
                            "anomalies",
                            "lags",
                            "site_id",
                            "species",
                        )
                    }
                    summary["matches"] = [
                        {
                            "sample_date": m["sample_date"],
                            "indicator_date": m["indicator_date"],
                            "indicator": round(m["indicator"], 5),
                            "lfmc": round(m["lfmc"], 2),
                        }
                        for m in r["matches"]
                    ]
                    table[ref] = summary
                    cache[key] = ref
        save(sid.split(":")[1], table)
        print(sid, len(cache), flush=True)


if __name__ == "__main__":
    main()
