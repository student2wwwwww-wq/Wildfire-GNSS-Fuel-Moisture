"""Read-only UM980 GPS L1 C/A adapters. See docs/receiver.md for protocol limits."""

import csv
import io
import json
import math
import struct
import zlib
from datetime import UTC, datetime, timedelta

import pyrtcm

GPS_EPOCH = datetime(1980, 1, 6, tzinfo=UTC)
OBSVMB_RECORD = struct.Struct("<HHddHHfHHfI")


def _utc(week, ms, leap):
    if not 0 <= week < 65536 or not 0 <= ms < 604800000 or not 0 <= leap <= 127:
        raise ValueError("Invalid GPS week, time of week or GPS-UTC offset")
    return GPS_EPOCH + timedelta(weeks=week, milliseconds=ms, seconds=-leap)


def _crc32(data):
    # N4 CRC has an initial remainder of 0 and no final XOR.
    return zlib.crc32(data, 0xFFFFFFFF) ^ 0xFFFFFFFF


def _ascii_messages(data):
    for line in data.splitlines():
        if not line:
            continue
        payload, _, checksum = line[1:].partition(b"*")
        if (
            not line.startswith(b"#")
            or len(checksum) != 8
            or _crc32(payload) != int(checksum, 16)
        ):
            raise ValueError("N4 ASCII checksum mismatch")
        header, body = payload.decode("ascii").split(";")
        fields = header.split(",")
        if len(fields) != 10 or fields[2:4] != ["GPS", "FINE"]:
            raise ValueError("Require GPS/FINE time in N4 ASCII header")
        yield (
            fields[0],
            _utc(int(fields[4]), int(fields[5]), int(fields[8])),
            body.split(","),
        )


def _satellites(time, fields):
    if len(fields) < 4 or len(fields) != 4 + int(fields[3]) * 6:
        raise ValueError("Invalid SATELLITEA count")
    if fields[0] != "GPS":
        return
    for i in range(4, len(fields), 6):
        prn, health, elevation, azimuth = fields[i : i + 4]
        el, az = float(elevation), float(azimuth)
        if not 0 <= el <= 90 or not 0 <= az < 360 or not 1 <= int(prn) <= 32:
            raise ValueError("Invalid GPS satellite geometry")
        yield {
            "time": time,
            "constellation": "GPS",
            "prn": int(prn),
            "elevation": el,
            "azimuth": az,
            "metadata": {
                "health": int(health),
                "visible": fields[1] == "TRUE",
                "complete_almanac": fields[2] == "TRUE",
            },
        }


def _l1(time, prn, cn0, **metadata):
    if any(isinstance(v, float) and not math.isfinite(v) for v in metadata.values()):
        raise ValueError("Nonfinite observation metadata")
    if not 1 <= prn <= 32 or not 0 < cn0 <= 80:
        raise ValueError("Invalid GPS L1 PRN or C/N0")
    return {
        "time": time,
        "constellation": "GPS",
        "signal": "L1CA",
        "frequency_hz": 1575420000,
        "prn": prn,
        "cn0_dbhz": cn0,
        "metadata": metadata,
    }


def _obs(time, rows):
    for row in rows:
        status = int(row[10], 16) if isinstance(row[10], str) else row[10]
        if ((status >> 16) & 7) or ((status >> 21) & 31) or 33 <= int(row[1]) <= 42:
            continue  # Only GPS L1 C/A in this profile.
        yield _l1(
            time,
            int(row[1]),
            int(row[7]) / 100,
            tracking_status=status,
            pseudorange_m=float(row[2]) if status & 0x1000 else None,
            carrier_phase_cycles=float(row[3]) if status & 0x400 else None,
            doppler_hz=float(row[6]),
            lock_s=float(row[9]),
        )


def _binary(data, binary_gps_fine):
    offset = 0
    while offset < len(data):
        header = data[offset : offset + 24]
        if len(header) != 24 or header[:3] != b"\xaa\x44\xb5":
            raise ValueError("Invalid OBSVMB header")
        msg, size, timeref, status, week, ms = struct.unpack_from("<HHBBHI", header, 4)
        if (timeref, status) != binary_gps_fine:
            raise ValueError(
                "Specify verified binary GPS and FINE codes matching the capture"
            )
        payload = data[offset + 24 : offset + 24 + size]
        end = offset + 24 + size
        if (
            msg != 12
            or size < 4
            or end + 4 > len(data)
            or size != 4 + 40 * int.from_bytes(payload[:4], "little")
        ):
            raise ValueError("Invalid OBSVMB message or length")
        if _crc32(data[offset:end]) != int.from_bytes(data[end : end + 4], "little"):
            raise ValueError("OBSVMB checksum mismatch")
        yield from _obs(
            _utc(week, ms, header[21]), OBSVMB_RECORD.iter_unpack(payload[4:])
        )
        offset = end + 4


def _rtcm(data, week, leap):
    if week is None or leap is None:
        raise ValueError("RTCM requires explicit GPS week and GPS-UTC offset")
    offset = 0
    station = None
    while offset < len(data):
        if data[offset] != 0xD3 or len(data) - offset < 6:
            raise ValueError("Invalid RTCM3 header")
        size = int.from_bytes(data[offset + 1 : offset + 3], "big")
        end = offset + 6 + size
        if not 2 <= size <= 1023 or end > len(data):
            raise ValueError("Invalid RTCM3 length")
        try:
            msg = pyrtcm.RTCMReader.parse(data[offset:end])
        except (
            pyrtcm.RTCMParseError,
            pyrtcm.RTCMTypeError,
            pyrtcm.RTCMMessageError,
            IndexError,
        ) as exc:
            raise ValueError("Invalid RTCM3 record") from exc
        offset = end
        if msg.identity not in {"1074", "1075", "1076", "1077"}:
            continue
        meta, _, cells = pyrtcm.parse_msm(msg)
        if station is not None and station != meta["station"]:
            raise ValueError("Separate RTCM stations before ingestion")
        station = meta["station"]
        time = _utc(week, meta["epoch"], leap)
        for cell in cells:
            if cell["CELLSIG"] == "1C":
                cn0 = cell.get("DF408", cell.get("DF403"))
                yield _l1(
                    time,
                    int(cell["CELLPRN"]),
                    cn0,
                    station=station,
                    message=msg.identity,
                )


def _logger(data, fmt):
    stream = io.StringIO(data.decode("utf-8-sig"))
    rows = (
        csv.DictReader(stream)
        if fmt == "csv"
        else (json.loads(line) for line in stream if line.strip())
    )
    for row in rows:
        try:
            if not isinstance(row, dict):
                raise TypeError("Expected one object per logger record")
            time = datetime.fromisoformat(row["time"])
            if time.tzinfo is None:
                raise ValueError("UTC offset missing")
            prn = int(str(row["prn"]))
            cn0, frequency, elevation, azimuth = (
                float(row[k])
                for k in ("cn0_dbhz", "frequency_hz", "elevation", "azimuth")
            )
            if (
                prn <= 0
                or not 0 < cn0 <= 80
                or not 0 < frequency < math.inf
                or not 0 <= elevation <= 90
                or not 0 <= azimuth < 360
            ):
                raise ValueError("Invalid signal measurement")
            quality = str(row.get("quality", "true")).lower()
            if quality not in {"true", "false", "1", "0"}:
                raise ValueError("Invalid logger quality flag")
            metadata = row.get("metadata") or {}
            if fmt == "csv" and metadata:
                metadata = json.loads(metadata)
            if not isinstance(metadata, dict):
                raise TypeError("Expected metadata object")
            json.dumps(metadata, allow_nan=False)
            yield {
                "time": time.astimezone(UTC),
                "prn": prn,
                "constellation": row["constellation"],
                "signal": row["signal"],
                "frequency_hz": frequency,
                "cn0_dbhz": cn0,
                "elevation": elevation,
                "azimuth": azimuth,
                "metadata": metadata,
                "quality": quality in {"true", "1"},
            }
        except (KeyError, TypeError, OverflowError) as exc:
            raise ValueError("Invalid logger fields, see docs/receiver.md") from exc


def parse_receiver(
    data: bytes,
    format: str,
    *,
    gps_utc_offset_s: int | None = None,
    gps_week: int | None = None,
    geometry: bytes | None = None,
    binary_gps_fine: tuple[int, int] | None = None,
) -> list[dict]:
    """Decode one receiver stream. The caller archives the exact input bytes separately."""
    fmt = format.lower()
    sats = {}
    for name, time, fields in _ascii_messages(geometry or b""):
        if name != "SATELLITEA":
            raise ValueError("Geometry must contain SATELLITEA")
        for sat in _satellites(time, fields):
            if (time, sat["prn"]) in sats and sats[time, sat["prn"]] != sat:
                raise ValueError("Conflicting SATELLITEA geometry")
            sats[time, sat["prn"]] = sat

    if fmt in {"csv", "jsonl"}:
        rows = list(_logger(data, fmt))
    elif fmt in {"obsvma", "satellitea"}:
        rows = []
        for name, time, fields in _ascii_messages(data):
            if name == "SATELLITEA":
                for sat in _satellites(time, fields):
                    key = (time, sat["prn"])
                    if key in sats and sats[key] != sat:
                        raise ValueError("Conflicting SATELLITEA geometry")
                    sats[key] = sat
            elif (
                name == "OBSVMA"
                and fmt == "obsvma"
                and len(fields) == 1 + int(fields[0]) * 11
            ):
                rows.extend(
                    _obs(time, (fields[i : i + 11] for i in range(1, len(fields), 11)))
                )
            else:
                raise ValueError("Unexpected N4 message or observation count")
        if fmt == "satellitea":
            return list(sats.values())
    elif fmt == "obsvmb":
        rows = list(_binary(data, binary_gps_fine))
    elif fmt == "rtcm3":
        rows = list(_rtcm(data, gps_week, gps_utc_offset_s))
    else:
        raise ValueError("Unrecognized receiver format")
    if not rows:
        raise ValueError("No supported observations")
    if fmt not in {"csv", "jsonl"}:
        for row in rows:
            sat = sats.get((row["time"], row["prn"]))
            row.update(elevation=None, azimuth=None)
            if sat is None:
                row["metadata"]["qc"] = "MISSING_GEOMETRY"
            elif (
                sat["metadata"]["health"]
                or not sat["metadata"]["visible"]
                or not sat["metadata"]["complete_almanac"]
            ):
                row["metadata"]["qc"] = "INVALID_GEOMETRY"
                row["quality"] = False
            else:
                row.update(elevation=sat["elevation"], azimuth=sat["azimuth"])
    return rows
