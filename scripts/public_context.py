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


def parse(source, text):
    rows = {}
    if source == "firms":
        reader = csv.DictReader(io.StringIO(text))
        if not {"latitude", "longitude", "acq_date", "acq_time", "confidence"} <= set(
            reader.fieldnames or []
        ):
            raise ValueError("Missing NASA columns")
        for item in reader:
            lat, lon = float(item["latitude"]), float(item["longitude"])
            if not (32 <= lat <= 43 and -125 <= lon <= -114):
                continue
            time = (
                datetime.strptime(
                    item["acq_date"] + item["acq_time"].zfill(4), "%Y-%m-%d%H%M"
                )
                .replace(tzinfo=UTC)
                .isoformat()
            )
            rows[(time, lat, lon)] = {
                "lat": lat,
                "lon": lon,
                "time": time,
                "metadata": {"confidence": item["confidence"]},
            }
    else:
        items = json.loads(text)
        if not isinstance(items, list) or not items:
            raise ValueError("Missing incident list")
        for item in items:
            if item["Type"] != "Wildfire":
                continue
            lat, lon = float(item["Latitude"]), float(item["Longitude"])
            if not (32 <= lat <= 43 and -125 <= lon <= -114):
                continue
            rows[item["UniqueId"]] = {
                "lat": lat,
                "lon": lon,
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
                records = parse(name, response.read().decode("utf-8-sig"))
            feeds[name] = {"fetched": datetime.now(UTC).isoformat(), "records": records}
            print(name, len(records), records[0]["time"] if records else "empty")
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
