"""Single-arc GNSS-IR and NASA CDDIS observation discovery, independent of GNSS-T."""

import gzip
import hashlib
import json
import lzma
import os
import re
import shutil
import subprocess
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
import numpy as np
from scipy.optimize import minimize_scalar

CMR = "https://cmr.earthdata.nasa.gov/search/granules.json"
COLLECTIONS = {
    "compact": ("C1406819470-CDDIS", "d"),
    "observation": ("C1406818946-CDDIS", "o"),
    "gps_navigation": ("C1406820051-CDDIS", "n"),
}


def discover(day: date, station: str = ""):
    """Yield NASA catalog entries for one UTC directory date, filtered by station prefix."""
    if station and not re.fullmatch(r"[a-zA-Z0-9]{4,9}", station):
        raise ValueError("Expected a 4–9 character station ID")
    for product, (collection, kind) in COLLECTIONS.items():
        prefix = day.strftime(f"gnss_data_daily_%Y_%j_%y{kind}_")
        params = {
            "collection_concept_id": collection,
            "producer_granule_id": prefix + "*",
            "options[producer_granule_id][pattern]": "true",
            "page_size": 1000,
            "page_num": 1,
        }
        while True:
            result = httpx.get(CMR, params=params, timeout=45)
            result.raise_for_status()
            entries = result.json()["feed"]["entry"]
            for entry in entries:
                for link in entry.get("links", []):
                    url = link.get("href", "")
                    root = day.strftime(
                        f"https://cddis.nasa.gov/archive/gnss/data/daily/%Y/%j/%y{kind}/"
                    )
                    name = url.removeprefix(root)
                    if (
                        not url.startswith(root)
                        or not name.lower().startswith(station.lower())
                        or not re.fullmatch(r"[A-Za-z0-9][\w.-]+", name)
                    ):
                        continue
                    yield {
                        "source": "nasa_cddis",
                        "product": product,
                        "id": entry["id"],
                        "url": url,
                    }
            if len(entries) < params["page_size"]:
                break
            params["page_num"] += 1


def download(entry: dict, directory: Path, username: str, password: str) -> Path:
    """Download a CMR-selected daily file. Only NASA Earthdata Login receives credentials."""
    url = entry["url"]
    if not re.fullmatch(
        r"https://cddis\.nasa\.gov/archive/gnss/data/daily/\d{4}/\d{3}/\d{2}[don]/[\w.-]+\.gz",
        url,
    ):
        raise ValueError("Expected a CDDIS daily gzip URL")
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / url.rsplit("/", 1)[1]
    manifest = target.with_suffix(target.suffix + ".json")
    if target.exists() and manifest.exists():
        metadata = json.loads(manifest.read_text())
        with target.open("rb") as existing:
            if (
                metadata["url"] == url
                and metadata["sha256"]
                == hashlib.file_digest(existing, "sha256").hexdigest()
            ):
                return target
        raise ValueError("Archive conflicts with download manifest")
    with httpx.Client(timeout=90) as client, TemporaryDirectory(dir=directory) as tmp:
        request = client.build_request("GET", url)
        for _ in range(10):
            address = request.url
            if (
                address.scheme != "https"
                or address.host not in {"cddis.nasa.gov", "urs.earthdata.nasa.gov"}
                or address.port not in (None, 443)
            ):
                raise ValueError("Unexpected CDDIS redirect")
            auth = (
                httpx.BasicAuth(username, password)
                if address.host == "urs.earthdata.nasa.gov"
                else None
            )
            request.headers.pop("Authorization", None)
            response = client.send(request, auth=auth)
            if response.next_request is None:
                break
            request = response.next_request
        if response.status_code != 200 or not response.content.startswith(b"\x1f\x8b"):
            raise ValueError(
                f"Earthdata returned HTTP {response.status_code} without a gzip file. Check CDDIS application authorization."
            )
        staged = Path(tmp) / target.name
        staged.write_bytes(response.content)
        with gzip.open(staged) as f:
            while f.read(1024 * 1024):
                pass
        checksum = hashlib.sha256(response.content).hexdigest()
        record = {
            **entry,
            "sha256": checksum,
            "retrieved": datetime.now(UTC).isoformat(),
        }
        if not target.exists():
            os.link(staged, target)
        with target.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != checksum:
                raise ValueError("Conflicting CDDIS file")
        with manifest.open("x", encoding="utf-8") as f:
            json.dump(record, f, indent=2)
    return target


def inspect_rinex(path: Path) -> dict:
    """Inspect observation declarations. Header SNR alone cannot establish arc quality."""
    path = Path(path)
    with path.open("rb") as source:
        checksum = hashlib.file_digest(source, "sha256").hexdigest()
    snr = defaultdict(list)
    system = None
    report = {"sha256": checksum, "file": path.name, "snr": snr}
    opener = gzip.open if path.suffix.lower() == ".gz" else open
    with opener(path, "rt", encoding="ascii", errors="replace") as stream:
        for _ in range(4096):
            line = stream.readline(2048)
            label = line[60:].strip()
            if label == "END OF HEADER":
                break
            if label == "RINEX VERSION / TYPE":
                report.update(version=float(line[:9]), kind=line[20], system=line[40])
            elif label == "MARKER NAME":
                report["station"] = line[:60].strip()
            elif label == "INTERVAL":
                report["interval_s"] = float(line[:10])
            elif label == "APPROX POSITION XYZ":
                report["ecef_m"] = [float(x) for x in line[:60].split()]
            elif label == "SYS / # / OBS TYPES":
                system = line[0].strip() or system
                if not system:
                    raise ValueError("Missing RINEX constellation")
                snr[system].extend(
                    code
                    for code in line[7:60].split()
                    if re.fullmatch(r"S\d[A-Z]", code)
                )
            elif label == "# / TYPES OF OBSERV":
                snr["legacy"].extend(
                    code for code in line[6:60].split() if re.fullmatch(r"S\d", code)
                )
        else:
            raise ValueError("Incomplete or unsupported RINEX header")
    if "kind" not in report:
        raise ValueError("Missing RINEX identification")
    report["status"] = "NOT_OBSERVATIONS"
    if report["kind"] == "O":
        report["status"] = "CHECK_ARCS" if any(snr.values()) else "NO_SNR_DECLARED"
    return report


def convert_rinex(path: Path):
    """Run the documented gnssrefl translator and check its generated observation file."""
    path = Path(path).resolve()
    report = inspect_rinex(path)
    if report["status"] != "CHECK_ARCS" or not (
        report["version"] == 2.11 or 3 <= report["version"] < 4
    ):
        raise ValueError("Require RINEX 2.11 or 3 observation file with SNR")
    env = os.environ.copy()
    for key in ("REFL_CODE", "ORBITS", "EXE"):
        if not env.get(key):
            raise ValueError(f"Set {key} for gnssrefl")
        env[key] = str(Path(env[key]).resolve())
    root = Path(env["REFL_CODE"])
    if any(root.glob("*/snr/*/*.snr66*")):
        raise ValueError("Use a fresh REFL_CODE workspace")
    start = datetime.now(UTC)
    with TemporaryDirectory() as workspace:
        working_copy = Path(workspace) / path.name
        shutil.copyfile(path, working_copy)
        subprocess.run(
            ["rinex2snr", "-input_file", str(working_copy)],
            cwd=workspace,
            env=env,
            check=True,
            timeout=1800,
        )
    candidates = [
        file
        for file in root.glob("*/snr/*/*.snr66*")
        if file.is_file() and file.stat().st_size
    ]
    if len(candidates) != 1:
        raise ValueError(
            "Expected one new snr66 product in dedicated REFL_CODE workspace"
        )
    output = candidates[0]
    with output.open("rb") as source:
        output_sha = hashlib.file_digest(source, "sha256").hexdigest()
    report.update(
        started=start.isoformat(),
        method="gnssrefl",
        version_gnssrefl=version("gnssrefl"),
        output=str(output),
        output_sha256=output_sha,
    )
    with Path(str(output) + ".json").open("x", encoding="utf8") as manifest:
        json.dump(report, manifest, indent=2)
    return report


def gps_l1_samples(
    path: Path,
    gps_day: date,
    gps_utc_offset_s: int,
    prn: int,
    start_s: float,
    end_s: float,
):
    """Select one GPS L1 segment from gnssrefl's SNR format, retaining GPS time metadata."""
    if (
        not 0 <= gps_utc_offset_s <= 127
        or not 1 <= prn <= 32
        or not 0 <= start_s < end_s <= 86400
    ):
        raise ValueError("Invalid time or GPS PRN")
    origin = datetime(gps_day.year, gps_day.month, gps_day.day, tzinfo=UTC)
    opener = {".xz": lzma.open, ".gz": gzip.open}.get(path.suffix, open)
    with opener(path, "rt", encoding="ascii") as stream:
        for line in stream:
            if line.lstrip().startswith(("%", "#")) or not line.strip():
                continue
            fields = line.split()
            if len(fields) < 7:
                raise ValueError("Incomplete gnssrefl SNR row")
            sat, el, az, seconds, _, _, cn0 = map(float, fields[:7])
            if sat != prn or not start_s <= seconds < end_s or cn0 == 0:
                continue
            yield {
                "prn": prn,
                "constellation": "GPS",
                "signal": "L1",
                "frequency_hz": 1575420000,
                "cn0_dbhz": cn0,
                "elevation": el,
                "azimuth": az,
                "time": origin + timedelta(seconds=seconds - gps_utc_offset_s),
                "metadata": {
                    "gps_day": gps_day.isoformat(),
                    "gps_sod": seconds,
                    "gps_utc_offset_s": gps_utc_offset_s,
                },
            }


def analyze_arc(
    samples: list[dict],
    *,
    antenna_height_m: float,
    stationary: bool,
    azimuth_mask: tuple[float, float] = (0, 360),
) -> dict:
    """Fit a planar stationary reflector on a single low-elevation rising or setting arc."""
    if stationary is not True or not 0 < antenna_height_m <= 100:
        raise ValueError("Require a fixed antenna with known height in metres")
    if (
        not samples
        or len(
            {
                (r["prn"], r["constellation"], r["signal"], r["frequency_hz"])
                for r in samples
            }
        )
        != 1
    ):
        raise ValueError("Require one satellite and one signal")
    low, high = azimuth_mask
    if not 0 <= low < 360 or not 0 <= high <= 360 or low == high:
        raise ValueError("Invalid azimuth mask")
    arc = []
    for row in samples:
        if not row.get("quality", True):
            continue
        az, el = row["azimuth"], row["elevation"]
        if (
            az is None
            or el is None
            or not (0 <= az < 360 and 0 <= el <= 90 and 0 < row["cn0_dbhz"] <= 80)
        ):
            raise ValueError("Invalid C/N0 or geometry")
        if row["time"].utcoffset() is None:
            raise ValueError("Missing time zone")
        inside = low <= az < high if low < high else (az >= low or az < high)
        if inside and 5 <= el <= 30:
            arc.append(row)
    if len(arc) < 30:
        raise ValueError("Need at least 30 samples inside the site mask")
    times = np.array([r["time"].timestamp() for r in arc])
    gaps = np.diff(times)
    el = np.array([r["elevation"] for r in arc])
    if (
        gaps.min() <= 0
        or gaps.max() > 90
        or np.ptp(el) < 5
        or not (np.all(np.diff(el) >= 0) or np.all(np.diff(el) <= 0))
    ):
        raise ValueError(
            "Require an ordered rising or setting arc with sufficient elevation span and cadence"
        )
    freq = arc[0]["frequency_hz"]
    if not 1e9 <= freq <= 2e9:
        raise ValueError("Require an L-band GNSS carrier in Hz")
    wavelength = 299792458.0 / freq
    x = np.sin(np.deg2rad(el))
    y = 10 ** (np.array([r["cn0_dbhz"] for r in arc]) / 20)
    # Joint least squares prevents the smooth direct term from absorbing the oscillation.
    trend = np.polynomial.polynomial.polyvander(x, 2)
    lower = max(0.5 * antenna_height_m, wavelength / np.ptp(x))  # at least two cycles
    upper = min(1.5 * antenna_height_m, wavelength / (4 * np.abs(np.diff(x)).max()))
    if lower >= upper:
        raise ValueError("Arc cannot resolve two unaliased cycles inside height bounds")

    def fit(height):
        theta = 4 * np.pi * height * x / wavelength
        design = np.column_stack((trend, np.cos(theta), np.sin(theta)))
        coeff, _, rank, _ = np.linalg.lstsq(design, y, rcond=None)
        if rank < 5:
            raise ValueError("Degenerate GNSS-IR geometry")
        return np.mean((design @ coeff - y) ** 2), coeff[-2:]

    heights = np.linspace(
        lower, upper, max(10, int(20 * (upper - lower) * np.ptp(x) / wavelength) + 1)
    )
    peak = int(np.argmin([fit(h)[0] for h in heights]))
    if peak in (0, len(heights) - 1):
        raise ValueError("Peak at a search boundary")
    optimum = minimize_scalar(
        lambda h: fit(h)[0],
        bounds=(heights[peak - 1], heights[peak + 1]),
        method="bounded",
    )
    residual, (c, s) = fit(optimum.x)
    amplitude = np.hypot(c, s)
    if not optimum.success or amplitude <= max(1e-8, np.sqrt(residual)):
        raise ValueError("No resolvable reflection")
    return {
        "method": "planar-ls-v1",
        "amplitude_vv": float(amplitude),
        "phase_deg": float(np.degrees(np.arctan2(-s, c))),
        "reflector_height_m": float(optimum.x),
        "sample_count": len(arc),
        "elevation_span_deg": float(np.ptp(el)),
        "rising": bool(el[-1] > el[0]),
    }
