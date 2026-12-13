"""Keyless, read-only public feeds. Export no local database or device information."""

import csv
import io
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from urllib.request import urlopen

URLS = {
    "firms": "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_USA_contiguous_and_Hawaii_24h.csv",
    "calfire": "https://incidents.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=true",
}


def timestamp(value):
    dt = datetime.fromisoformat(value)
    if not dt.tzinfo:
        raise ValueError("Missing timezone")
    return dt.astimezone(UTC).isoformat()


def _opt_float(value):
    if value in (None, ""):
        return None
    try:
        return round(float(value), 2)
    except ValueError:
        return None


def parse_firms(text):
    reader = csv.DictReader(io.StringIO(text))
    if not {"latitude", "longitude", "acq_date", "acq_time", "confidence"} <= set(
        reader.fieldnames or []
    ):
        raise ValueError("Missing NASA columns")
    ca_rows = {}
    us_rows = {}
    for item in reader:
        lat, lon = float(item["latitude"]), float(item["longitude"])
        # Keep Continental U.S. + border corridor (24.5-49.5N, 125.5-66.5W)
        if not (24.5 <= lat <= 49.5 and -125.5 <= lon <= -66.5):
            continue
        time = (
            datetime.strptime(
                item["acq_date"] + item["acq_time"].zfill(4), "%Y-%m-%d%H%M"
            )
            .replace(tzinfo=UTC)
            .isoformat()
        )
        meta = {"confidence": item["confidence"]}
        frp = _opt_float(item.get("frp"))
        if frp is not None:
            meta["frp"] = frp
        ti4 = _opt_float(item.get("bright_ti4"))
        if ti4 is not None:
            meta["bright_ti4"] = ti4
        if item.get("daynight"):
            meta["daynight"] = item["daynight"]
        record = {
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "time": time,
            "metadata": meta,
        }
        key = (time, record["lat"], record["lon"])
        us_rows[key] = record
        if 32 <= lat <= 43 and -125 <= lon <= -114:
            ca_rows[key] = record

    return (
        sorted(ca_rows.values(), key=lambda r: r["time"], reverse=True),
        sorted(us_rows.values(), key=lambda r: r["time"], reverse=True),
    )


def parse_calfire(text):
    items = json.loads(text)
    if not isinstance(items, list) or not items:
        raise ValueError("Missing incident list")
    rows = {}
    for item in items:
        if item["Type"] != "Wildfire":
            continue
        lat, lon = float(item["Latitude"]), float(item["Longitude"])
        if not (32 <= lat <= 43 and -125 <= lon <= -114):
            continue
        rows[item["UniqueId"]] = {
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "time": timestamp(item["Started"]),
            "updated": timestamp(item["Updated"]),
            "metadata": {
                "name": str(item["Name"])[:100],
                "final": item.get("Final"),
            },
        }
    return sorted(rows.values(), key=lambda r: r["time"], reverse=True)


def refresh(path):
    feeds = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    success = 0
    for name, url in URLS.items():
        try:
            with urlopen(url, timeout=50) as response:
                raw = response.read().decode("utf-8-sig")
            fetched = datetime.now(UTC).isoformat()
            if name == "firms":
                ca_records, us_records = parse_firms(raw)
                feeds["firms"] = {"fetched": fetched, "records": ca_records}
                feeds["firms_us"] = {"fetched": fetched, "records": us_records}
                print(
                    "firms_ca",
                    len(ca_records),
                    "firms_us",
                    len(us_records),
                    us_records[0]["time"] if us_records else "empty",
                )
            else:
                records = parse_calfire(raw)
                feeds["calfire"] = {"fetched": fetched, "records": records}
                print(
                    "calfire", len(records), records[0]["time"] if records else "empty"
                )
            success += 1
        except (OSError, ValueError, KeyError, TypeError) as exc:
            print(name, type(exc).__name__)
            feeds.setdefault(name, {})["failed"] = True
    if not success:
        raise RuntimeError("No upstream feed available")
    path.write_text(
        json.dumps(feeds, allow_nan=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    refresh(Path(sys.argv[1]))
