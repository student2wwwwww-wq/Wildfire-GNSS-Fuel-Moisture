"""Read attributed field, model and historical reflection products without inferring NMRI."""

import csv
import hashlib
import math
import os
import re
import tempfile
import threading
from datetime import UTC, date, datetime
from pathlib import Path

import httpx
import netCDF4
import numpy as np

DRYAD = "10.5061/dryad.rjdfn2zkw"
ZENODO = "10.5281/zenodo.23655671"
V13 = "PBOH20_GNSS_VOD_Correlations_AllYear_V13.nc"
FUELS = ("chamise", "chamise_old_growth", "sage_black", "ceanothus_bigpod")
# netCDF-C can crash when simultaneous API calls use the same runtime.
_NETCDF_LOCK = threading.Lock()

# Dryad v3 files and hashes from https://datadryad.org/api/v2/versions/418509/files
_FILES = {
    "dryad_field": (
        "lfmc_observations.csv",
        "https://datadryad.org/api/v2/files/4548499/download",
        "4de77f928aa335d31d9dd038c95ee5e195ceead6e064da6e18c2157288f533ff",
    ),
    "dryad_model": (
        "sba_lfmc_1987-2019.nc",
        "https://datadryad.org/api/v2/files/4548498/download",
        "38ad754e463d61d780cad398ef12584d3d5e0bf54fbf6990feb38010fcd4b58e",
    ),
    "zenodo_nmri": (
        V13,
        f"https://zenodo.org/api/records/23655671/files/{V13}/content",
        "a00e546d068ce51d0e83da3d01554e354729842cc87c5c3a444198c9eada75a4",
    ),
}


def _station(name):
    if not name or not re.fullmatch(r"[a-zA-Z0-9]{4}", name):
        raise ValueError("PBO requires a four-character station code")
    return name.lower()


def fetch_public(source: str, destination: Path, *, site_id=None) -> Path:
    """Cache pinned releases. Atomic creation protects existing raw files."""
    token_name = None
    if source == "pbo_h2o":
        station = _station(site_id)
        name = f"{station}_v1.csv"
        url = f"https://data.earthscope.org/archive/gnss/products/ucb_h2o/by_site/{station[0]}/{name}"
        expected = None
        token_name = "EARTHSCOPE_TOKEN"
    elif source in _FILES:
        name, url, expected = _FILES[source]
        if source.startswith("dryad"):
            token_name = "DRYAD_TOKEN"
    else:
        raise ValueError("Unknown public product")
    destination.mkdir(parents=True, exist_ok=True)
    target = destination / name
    if target.exists():
        if expected:
            with target.open("rb") as file:
                if hashlib.file_digest(file, "sha256").hexdigest() != expected:
                    raise ValueError("Cached file failed verification")
        return target
    headers = {}
    if token_name:
        if not os.getenv(token_name):
            raise ValueError(f"Set {token_name} to access this archive")
        headers["Authorization"] = f"Bearer {os.environ[token_name]}"
    sha = hashlib.sha256()
    with tempfile.TemporaryDirectory(dir=destination) as staging:
        temp = Path(staging) / name
        with httpx.stream(
            "GET", url, headers=headers, follow_redirects=True, timeout=90
        ) as response:
            if response.status_code != 200:
                raise ValueError(f"{source} returned HTTP {response.status_code}")
            with temp.open("xb") as f:
                for chunk in response.iter_bytes(1024 * 1024):
                    sha.update(chunk)
                    f.write(chunk)
        if expected and sha.hexdigest() != expected:
            raise ValueError("Downloaded file failed verification")
        if source == "pbo_h2o" and next(parse_public(source, temp), None) is None:
            raise ValueError("No NMRI records in response")
        try:
            os.link(temp, target)
        except FileExistsError:
            with target.open("rb") as f:
                if hashlib.file_digest(f, "sha256").digest() != sha.digest():
                    raise ValueError("Conflicting simultaneous import") from None
    return target


def _day(text):
    if "T" in text:
        instant = datetime.fromisoformat(text.strip())
        if instant.tzinfo is None:
            raise ValueError("Missing time zone in product timestamp")
        return instant.astimezone(UTC)
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%Y/%m/%d", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(text.strip(), fmt).replace(tzinfo=UTC)
        except ValueError:
            continue
    raise ValueError(f"Unsupported date {text!r}")


def _field(path):
    aliases = {
        "chamise_new_growth": "chamise",
        "old_growth_chamise": "chamise_old_growth",
        "black_sage": "sage_black",
        "bigpod_ceanothus": "ceanothus_bigpod",
    }
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        if not {"site", "latitude", "longitude", "percent", "date", "fuel"} <= set(
            rows.fieldnames or []
        ):
            raise ValueError("Expected Dryad lfmc_observations.csv")
        for row in rows:
            fuel = re.sub(r"[\s-]+", "_", row["fuel"].lower().strip())
            species = aliases.get(fuel, fuel)
            if species not in FUELS:
                continue
            yield {
                "site_id": row["site"].strip(),
                "lat": float(row["latitude"]),
                "lon": float(row["longitude"]),
                "time": _day(row["date"]),
                "value": float(row["percent"]),
                "species": species,
                "quality": True,
                "metadata": {
                    "doi": DRYAD,
                    "version": 3,
                    "precision": "day",
                    "fuel": row["fuel"],
                    "line": rows.line_num,
                },
            }


def _pbo(path, site_id=None, good_flags=None):
    station = _station(site_id or path.stem.split("_")[0])
    with path.open(encoding="utf-8-sig", newline="") as stream:
        header = []
        for line in stream:
            columns = next(csv.reader([line]))
            names = [
                re.sub("[^a-z0-9]", "", n.partition("(")[0].lower()) for n in columns
            ]
            if "nmri" in names or "vegnmri" in names:
                break
            header.append(line)
            if len(header) > 30:
                raise ValueError("PBO header missing NMRI")
        else:
            raise ValueError("PBO header missing NMRI")
        if len(header) < 4:
            raise ValueError("PBO station coordinates missing")
        # Feldman et al. read latitude then east longitude on the fourth line.
        values = re.findall(r"(?<![\w.])[-+]?\d+(?:\.\d*)?(?![\w.])", header[3])
        if len(values) < 2:
            raise ValueError("Unrecognized PBO coordinate format")
        lat, lon = map(float, values[:2])
        if 180 < lon <= 360:
            lon -= 360
        index = names.index("vegnmri" if "vegnmri" in names else "nmri")
        release = re.search(r"Release_version\s*=\s*([\d.]+)", "".join(header))
        flag_index = next(
            (
                i
                for i, n in enumerate(names)
                if n
                in {
                    "vegqual",
                    "vegquality",
                    "vegflag",
                    "nmriquality",
                    "vegetationquality",
                    "vegetationqualflg",
                    "nmriqual",
                    "nmriflag",
                }
            ),
            None,
        )
        allowed = set(good_flags or ())
        if flag_index is not None and re.search(
            r"\(valid\s*=\s*1\)", columns[flag_index], re.IGNORECASE
        ):
            if allowed - {"1"}:
                raise ValueError("PBO header specifies valid=1")
            allowed = {"1"}
        for line_num, row in enumerate(csv.reader(stream), len(header) + 2):
            if not row:
                continue
            if len(row) == len(names) + 1 and not row[-1].strip():
                row.pop()  # Release 2.5 terminates each data row with a comma.
            if len(row) != len(names):
                raise ValueError(f"Malformed PBO record at line {line_num}")
            raw = row[index].strip()
            if raw.lower() in {"", "nan", "na", "null"}:
                continue
            flag = row[flag_index].strip() if flag_index is not None else None
            yield {
                "site_id": station,
                "lat": lat,
                "lon": lon,
                "time": _day(row[0]),
                "value": float(raw),
                "quality": bool(flag and flag in allowed),
                "metadata": {
                    "station": station,
                    "product": "PBO H2O",
                    "file_version": "v1",
                    "release": release[1] if release else None,
                    "precision": "day",
                    "veg_quality": flag,
                    "raw_mp1rms_m": float(row[1])
                    if names[1] == "rawmp1rms" and row[1].strip()
                    else None,
                    "clean_mp1rms_m": float(row[2])
                    if names[2] == "cleanmp1rms" and row[2].strip()
                    else None,
                    "line": line_num,
                    "metric": "mp1rms-derived NMRI",
                },
            }


def _zenodo(ds):
    means = ds["NMRI_Mat_Mean"][:]
    coords = ds["latlon_Mat"][:]
    correlations = ds["corr_VOD_L_Mat"][0, :, 0]
    for i in range(len(means)):
        if np.ma.is_masked(means[i]) or not math.isfinite(means[i]):
            continue
        meta = {
            "doi": ZENODO,
            "version": "V13",
            "precision": "period",
            "period_start": "2015-01-01",
            "period_end": "2017-12-31",
            "site_index": i,
            "variable": "NMRI_Mat_Mean",
            "aggregation": "Mean of day-of-year means",
            "eligible_for_daily_matching": False,
        }
        if not np.ma.is_masked(correlations[i]) and math.isfinite(correlations[i]):
            meta["published_raw_l_band_vod_correlation"] = float(correlations[i])
        yield {
            "site_id": f"zenodo-{i}",
            "lat": float(coords[i, 0]),
            "lon": float(coords[i, 1]),
            "time": _day(meta["period_start"]),
            "value": float(means[i]),
            "quality": False,
            "metadata": meta,
        }


def _model(ds, bbox=None, start=None, end=None):
    west, south, east, north = bbox if bbox is not None else (-180, -90, 180, 90)
    if not (-180 <= west <= east <= 180 and -90 <= south <= north <= 90):
        raise ValueError("Invalid [west,south,east,north] bounding box")
    first = date.fromisoformat(start) if start else date.min
    last = date.fromisoformat(end) if end else date.max
    if first > last:
        raise ValueError("Inverted date range")
    lat, lon = ds["latitude"][:], ds["longitude"][:]
    if lat.ndim != 1 or lon.ndim != 1:
        raise ValueError("Expected 1-D latitude and longitude")
    ys = np.flatnonzero((lat >= south) & (lat <= north))
    xs = np.flatnonzero((lon >= west) & (lon <= east))
    if not len(ys) or not len(xs):
        return
    times = ds["time"]
    dates = netCDF4.num2date(
        times[:], times.units, calendar=getattr(times, "calendar", "standard")
    )
    for t, stamp in enumerate(dates):
        day = date(stamp.year, stamp.month, stamp.day)
        if not first <= day <= last:
            continue
        for fuel in FUELS:
            variable = ds[fuel]
            indices = {"time": t, "latitude": ys, "longitude": xs}
            if set(variable.dimensions) != set(indices):
                raise ValueError("Unexpected Dryad grid dimensions")
            selection = tuple(indices[d] for d in variable.dimensions)
            values = variable[selection]
            unc = ds.variables.get(fuel + "_uncertainty")
            if unc is not None and unc.dimensions != variable.dimensions:
                raise ValueError("Uncertainty grid dimensions differ")
            errors = (
                unc[selection] if unc is not None else np.ma.masked_all(values.shape)
            )
            if variable.dimensions.index("longitude") < variable.dimensions.index(
                "latitude"
            ):
                values, errors = values.T, errors.T
            for iy, ix in np.argwhere(
                np.isfinite(np.ma.filled(values.astype(float), np.nan))
            ):
                y, x = int(ys[iy]), int(xs[ix])
                error = errors[iy, ix]
                uncertainty = (
                    None
                    if np.ma.is_masked(error) or not math.isfinite(error)
                    else float(error)
                )
                yield {
                    "site_id": f"dryad-grid-{y}-{x}",
                    "lat": float(lat[y]),
                    "lon": float(lon[x]),
                    "time": datetime(day.year, day.month, day.day, tzinfo=UTC),
                    "value": float(values[iy, ix]),
                    "species": fuel,
                    "uncertainty": uncertainty,
                    "quality": True,
                    "metadata": {
                        "doi": DRYAD,
                        "version": 3,
                        "precision": "day",
                        "grid_index": [t, y, x],
                        "resolution_m": 1000,
                        "variable": fuel,
                        "kind": "model",
                    },
                }


def _records(source, path, options):
    if source == "pbo_h2o":
        yield from _pbo(path, **options)
    elif source == "dryad_field":
        yield from _field(path, **options)
    elif source in ("zenodo_nmri", "dryad_model"):
        with _NETCDF_LOCK, netCDF4.Dataset(str(path), "r") as ds:
            reader = _zenodo if source == "zenodo_nmri" else _model
            yield from reader(ds, **options)
    else:
        raise ValueError("Unknown public product")


def parse_public(source: str, path: Path, **options):
    """Stream normalized records, preserving precision and source-local identifiers."""
    try:
        for row in _records(source, Path(path), options):
            if not row["site_id"] or not (
                -90 <= row["lat"] <= 90 and -180 <= row["lon"] <= 180
            ):
                raise ValueError("Invalid station or coordinates")
            if not math.isfinite(row["value"]) or (
                source.startswith("dryad") and row["value"] < 0
            ):
                raise ValueError("Invalid measurement")
            if row.get("uncertainty") is not None and row["uncertainty"] < 0:
                raise ValueError("Negative uncertainty")
            yield row
    except (IndexError, KeyError, TypeError, AttributeError, OSError, csv.Error) as exc:
        raise ValueError(f"Invalid {source} file or options") from exc
