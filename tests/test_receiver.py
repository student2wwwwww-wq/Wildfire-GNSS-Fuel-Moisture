"""Synthetic wire frames, with invented test calibration bytes for binary time tags."""

import json
import struct
from datetime import UTC, datetime

import pyrtcm
import pytest

from app.receiver import parse_receiver


def crc(data):
    value = 0
    for byte in data:
        value ^= byte
        for _ in range(8):
            value = (value >> 1) ^ (0xEDB88320 if value & 1 else 0)
    return value


def line(name, body, t=117395000):
    payload = f"{name},94,GPS,FINE,2190,{t},0,0,18,17;{body}".encode()
    return b"#" + payload + f"*{crc(payload):08x}\r\n".encode()


SAT = line("SATELLITEA", "GPS,TRUE,TRUE,1,3,0,25,300,0,0")
OBS = line("OBSVMA", "1,0,3,21000000,1,0,0,-2,4100,0,12,00181c23")


def test_ascii_exact_epoch():
    (row,) = parse_receiver(OBS + SAT, "obsvma")
    assert row["time"] == datetime(2021, 12, 27, 8, 36, 17, tzinfo=UTC)
    assert (row["cn0_dbhz"], row["elevation"], row["azimuth"]) == (41, 25, 300)
    assert parse_receiver(OBS, "obsvma")[0]["metadata"]["qc"] == "MISSING_GEOMETRY"
    with pytest.raises(ValueError, match="checksum"):
        parse_receiver(OBS.replace(b"4100", b"4300"), "obsvma")


def test_binary_time_codes_and_length():
    header = struct.pack(
        "<3sBHHBBHIIBBH", b"\xaa\x44\xb5", 0, 12, 44, 3, 2, 2190, 117395000, 0, 0, 18, 0
    )
    obs = struct.pack(
        "<IHHddHHfHHfI", 1, 0, 3, 21000000, 1, 0, 0, -2, 4100, 0, 12, 0x00181C23
    )
    data = header + obs + struct.pack("<I", crc(header + obs))
    with pytest.raises(ValueError, match="verified"):
        parse_receiver(data, "obsvmb")
    with pytest.raises(ValueError, match="length"):
        parse_receiver(data[:-1], "obsvmb", binary_gps_fine=(3, 2))
    assert parse_receiver(
        data, "obsvmb", geometry=SAT, binary_gps_fine=(3, 2)
    ) == parse_receiver(OBS + SAT, "obsvma")


def test_msm4():
    # GPS MSM4, one cell with PRN 3 and signal 2.
    bits = f"{1074:012b}{1:012b}{117395000:030b}" + "0" * 19
    bits += "001" + "0" * 61 + "01" + "0" * 30 + "1"
    bits += "0" * (8 + 10 + 15 + 22 + 4 + 1) + f"{41:06b}"
    bits += "0" * (-len(bits) % 8)
    payload = int(bits, 2).to_bytes(len(bits) // 8, "big")
    packet = b"\xd3" + len(payload).to_bytes(2, "big") + payload
    packet += pyrtcm.calc_crc24q(packet).to_bytes(3, "big")
    (row,) = parse_receiver(
        packet, "rtcm3", gps_week=2190, gps_utc_offset_s=18, geometry=SAT
    )
    assert (row["prn"], row["cn0_dbhz"], row["azimuth"]) == (3, 41, 300)
    with pytest.raises(ValueError, match="GPS week"):
        parse_receiver(packet, "rtcm3")


def test_logger():
    data = b"time,prn,constellation,signal,frequency_hz,cn0_dbhz,elevation,azimuth\n2025-01-01T01:00:00+01:00,5,GPS,L1CA,1575420000,44,20,100"
    (row,) = parse_receiver(data, "csv")
    assert row["time"] == datetime(2025, 1, 1, tzinfo=UTC)
    assert parse_receiver(json.dumps(row, default=str).encode(), "jsonl") == [row]
    with pytest.raises(ValueError, match="UTC offset"):
        parse_receiver(data.replace(b"+01:00", b""), "csv")
