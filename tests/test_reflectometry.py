import gzip
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np
import pytest

from app.reflectometry import (
    analyze_arc,
    convert_rinex,
    download,
    gps_l1_samples,
    inspect_rinex,
)


def test_cddis_redirect_and_archive(tmp_path, monkeypatch):
    url = "https://cddis.nasa.gov/archive/gnss/data/daily/2025/001/25o/demo0010.25o.gz"
    login = "https://urs.earthdata.nasa.gov/oauth/authorize"
    data = gzip.compress(b"synthetic")

    def serve(request):
        if request.url == login:
            assert "authorization" in request.headers
            return httpx.Response(302, headers={"location": url + "?authorized"})
        assert "authorization" not in request.headers
        if request.url == url:
            return httpx.Response(302, headers={"location": login})
        return httpx.Response(200, content=data)

    client = httpx.Client(transport=httpx.MockTransport(serve))
    monkeypatch.setattr(httpx, "Client", lambda **kw: client)
    entry = {"url": url, "source": "nasa_cddis", "id": "synthetic"}
    path = download(entry, tmp_path, "fixture", "fixture")
    assert path.read_bytes() == data
    assert json.loads((tmp_path / (path.name + ".json")).read_text())["url"] == url
    assert download(entry, tmp_path, "fixture", "fixture") == path


def test_snr_time_rollover_and_signal_selection(tmp_path):
    path = tmp_path / "sample.snr66"
    path.write_text(
        "3 14 192 1 0 0 41 42\n3 15 190 16 0 0 0 44\n4 19 192 2 0 0 42 43\n",
        encoding="ascii",
    )
    (row,) = gps_l1_samples(path, date(2025, 1, 1), 18, 3, 0, 300)
    assert row["time"] == datetime(2024, 12, 31, 23, 59, 43, tzinfo=UTC)
    assert row["cn0_dbhz"] == 41


@pytest.mark.parametrize("rising", [True, False])
def test_planar_reflector(rising):
    elevations = np.linspace(5, 30, 101)
    if not rising:
        elevations = elevations[::-1]
    rows = []
    for i, el in enumerate(elevations):
        x = np.sin(np.deg2rad(el))
        phase = 4 * np.pi * 2.1 * x * 1575420000 / 299792458 + np.pi / 3
        rows.append(
            {
                "prn": 5,
                "constellation": "GPS",
                "signal": "L1CA",
                "frequency_hz": 1575420000,
                "time": datetime(2024, 1, 1, tzinfo=UTC) + timedelta(seconds=i * 15),
                "elevation": el,
                "azimuth": 310,
                "cn0_dbhz": 20 * np.log10(100 + 20 * x + 4 * np.cos(phase)),
            }
        )
    result = analyze_arc(
        rows, antenna_height_m=2, stationary=True, azimuth_mask=(305, 10)
    )
    assert result["phase_deg"] == pytest.approx(60, abs=0.01)
    assert result["reflector_height_m"] == pytest.approx(2.1, abs=1e-5)
    assert result["amplitude_vv"] == pytest.approx(4, abs=1e-4)
    assert result["rising"] is rising
    with pytest.raises(ValueError, match="fixed antenna"):
        analyze_arc(rows, antenna_height_m=2, stationary=False)
    with pytest.raises(ValueError, match="30 samples"):
        analyze_arc(rows, antenna_height_m=2, stationary=True, azimuth_mask=(10, 200))
    with pytest.raises(ValueError, match="ordered"):
        analyze_arc(rows + rows, antenna_height_m=2, stationary=True)


def test_rinex_snr_declarations(tmp_path):
    path = tmp_path / "sample.rnx.gz"
    for code, expected in [("S1C", "CHECK_ARCS"), ("L1C", "NO_SNR_DECLARED")]:
        with gzip.open(path, "wt", encoding="ascii") as out:
            for data, label in [
                ("     3.03           OBSERVATION DATA    M", "RINEX VERSION / TYPE"),
                ("G    2 C1C " + code, "SYS / # / OBS TYPES"),
                ("", "END OF HEADER"),
            ]:
                out.write(data.ljust(60) + label + "\n")
        assert inspect_rinex(path)["status"] == expected


def test_translation_isolates_original_and_reports_provenance(tmp_path, monkeypatch):
    source = tmp_path / "demo0010.25o"
    source.write_text(
        "     2.11           OBSERVATION DATA    G".ljust(60)
        + "RINEX VERSION / TYPE\n"
        + "     2    C1    S1".ljust(60)
        + "# / TYPES OF OBSERV\n"
        + " " * 60
        + "END OF HEADER\n",
        encoding="ascii",
    )
    checksum = inspect_rinex(source)["sha256"]
    output = tmp_path / "2025" / "snr" / "demo" / "demo0010.25.snr66"
    for name in ("REFL_CODE", "ORBITS", "EXE"):
        monkeypatch.setenv(name, str(tmp_path))

    def fake_run(command, **kwargs):
        assert command[:2] == ["rinex2snr", "-input_file"]
        assert Path(command[2]).read_bytes() == source.read_bytes()
        Path(command[2]).write_text("intermediate")
        output.parent.mkdir(parents=True)
        output.write_text("3 15 98 25 0 0 41 42\n")

    monkeypatch.setattr("app.reflectometry.subprocess.run", fake_run)
    monkeypatch.setattr("app.reflectometry.version", lambda package: "test")
    report = convert_rinex(source)
    assert report["sha256"] == checksum == inspect_rinex(source)["sha256"]
    assert report["output"] == str(output.resolve())
    assert Path(str(output) + ".json").is_file()
    with pytest.raises(ValueError, match="fresh"):
        convert_rinex(source)
