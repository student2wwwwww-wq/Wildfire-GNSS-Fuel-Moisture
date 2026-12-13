"""End-to-end API, fixture, SSE, vehicle adapter, and Alembic migration tests."""

import asyncio
import json
import os
import secrets
import subprocess
import sys
from base64 import b64encode
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import netCDF4
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.schema import CreateSchema, DropSchema

from app import db, schemas, sources, vehicle
from app.config import Settings
from app.main import create_app
from app.public_data import parse_public
from tests.test_receiver import line as n4_line

BASE = "/api/v1"
FIXTURES = Path(__file__).resolve().parent / "fixtures"
PROTOCOL = {
    "tolerance_s": 1,
    "calibration": {
        "id": "synthetic-cal",
        "b0_db": 1.5,
        "frame": [{"az_min": 0, "az_max": 180, "el_min": 0, "el_max": 90, "db": 0.5}],
    },
}


@pytest.fixture
def database_url(tmp_path):
    if os.getenv("TEST_POSTGIS") != "1":
        yield "sqlite:///" + (tmp_path / "e2e.db").as_posix()
        return
    root = db.connect(os.environ["DATABASE_URL"])
    schema = "test_" + secrets.token_hex(12)
    with root.begin() as c:
        c.execute(CreateSchema(schema))
    try:
        url = root.url.update_query_dict({"options": f"-csearch_path={schema},public"})
        yield url.render_as_string(hide_password=False)
    finally:
        with root.begin() as c:
            c.execute(DropSchema(schema, cascade=True))
        root.dispose()


@pytest.fixture
def api_app(tmp_path, database_url):
    token = secrets.token_urlsafe(32)
    config = Settings(database_url=database_url, raw_dir=tmp_path, admin_token=token)
    engine = db.connect(database_url)
    db.schema.create_all(engine, checkfirst=False)
    engine.dispose()
    return create_app(config), token


@pytest.fixture
def client(api_app):
    application, token = api_app
    with TestClient(
        application, headers={"Authorization": "Bearer " + token}
    ) as test_client:
        yield test_client


def _register(client, device_id, kind, **extra):
    payload = {
        "device_id": device_id,
        "site_id": "synthetic-site",
        "experiment_id": "synthetic-exp",
        "lat": 34.0,
        "lon": -118.0,
        "kind": kind,
        "model": "SYNTHETIC",
        "protocol": PROTOCOL,
        **extra,
    }
    response = client.post(BASE + "/devices/register", json=payload)
    assert response.status_code == 201, response.text
    return {
        "Authorization": "Bearer " + response.json()["token"],
        "X-Device-ID": device_id,
    }


def test_gnss_ir_api_ingestion_and_isolation(client):
    headers = _register(client, "ir-logger", "fixed_ir", model="UM980")
    elevations = np.linspace(5, 30, 80)
    samples = []
    for i, el in enumerate(elevations):
        x = np.sin(np.deg2rad(el))
        phase = 4 * np.pi * 2.1 * x * 1575420000 / 299792458 + np.pi / 3
        samples.append(
            {
                "prn": 5,
                "constellation": "GPS",
                "signal": "L1CA",
                "frequency_hz": 1575420000,
                "time": (
                    datetime(2025, 6, 1, 18, 0, tzinfo=UTC) + timedelta(seconds=i * 15)
                ).isoformat(),
                "elevation": float(el),
                "azimuth": 310.0,
                "cn0_dbhz": float(20 * np.log10(100 + 20 * x + 4 * np.cos(phase))),
            }
        )
    payload = {
        "batch_id": "ir-arc-1",
        "mode": "historical",
        "stationary": True,
        "antenna_height_m": 2.0,
        "azimuth_mask": [300, 320],
        "samples": samples,
    }
    res = client.post(BASE + "/ingest/gnss-ir", headers=headers, json=payload)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["reflector_height_m"] == pytest.approx(2.1, abs=1e-4)
    assert body["amplitude_vv"] == pytest.approx(4.0, abs=1e-3)
    assert body["phase_deg"] == pytest.approx(60.0, abs=0.05)

    queried = client.get(BASE + "/analysis/gnss-ir").json()
    assert queried["count"] == 1
    assert queried["valid_count"] == 1
    assert client.get(BASE + "/analysis/transmissometry").json()["count"] == 0
    assert client.get(BASE + "/nmri/history").json()["count"] == 0

    moving = client.post(
        BASE + "/ingest/gnss-ir",
        headers=headers,
        json={**payload, "batch_id": "ir-moving", "stationary": False},
    )
    assert moving.status_code == 422


def test_um980_file_batch_csv_fixtures_and_missing_geometry_flag(client):
    headers = _register(
        client,
        "pi-logger",
        "um980",
        model="UM980",
        firmware="R4.10Build11826-synthetic",
        antenna="43x50mm-RHCP-helical",
    )
    device_meta = client.get(BASE + "/devices/pi-logger").json()
    assert device_meta["configuration"]["firmware"] == "R4.10Build11826-synthetic"
    assert device_meta["configuration"]["antenna"] == "43x50mm-RHCP-helical"
    ref_b64 = b64encode(
        (FIXTURES / "synthetic_um980_reference.csv").read_bytes()
    ).decode("ascii")
    test_b64 = b64encode((FIXTURES / "synthetic_um980_test.csv").read_bytes()).decode(
        "ascii"
    )

    res = client.post(
        BASE + "/ingest/um980/batch",
        headers=headers,
        json={
            "batch_id": "csv-files-1",
            "mode": "historical",
            "files": [
                {"role": "reference", "format": "csv", "content_b64": ref_b64},
                {"role": "test", "format": "csv", "content_b64": test_b64},
            ],
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["matched_count"] == 3
    assert res.json()["corrected_count"] == 3

    # Native OBSVMA without SATELLITEA geometry produces a matched pair flagged MISSING_GEOMETRY.
    obs_ref = n4_line("OBSVMA", "1,0,3,21000000,1,0,0,-2,4500,0,12,00181c23")
    obs_test = n4_line("OBSVMA", "1,0,3,21000000,1,0,0,-2,3900,0,12,00181c23")
    res2 = client.post(
        BASE + "/ingest/um980/batch",
        headers=headers,
        json={
            "batch_id": "obsvma-no-geom",
            "mode": "historical",
            "files": [
                {
                    "role": "reference",
                    "format": "obsvma",
                    "content_b64": b64encode(obs_ref).decode("ascii"),
                },
                {
                    "role": "test",
                    "format": "obsvma",
                    "content_b64": b64encode(obs_test).decode("ascii"),
                },
            ],
        },
    )
    assert res2.status_code == 200, res2.text
    assert res2.json()["matched_count"] == 1
    assert res2.json()["corrected_count"] == 0

    report = client.get(BASE + "/analysis/transmissometry").json()
    assert report["crs"] == "EPSG:4326"
    assert report["count"] == 4
    assert report["valid_count"] == 3
    uncorrected = [r for r in report["records"] if not r["quality"]]
    assert len(uncorrected) == 1
    assert uncorrected[0]["raw_db"] == pytest.approx(6.0)
    assert uncorrected[0]["corrected_db"] is None
    assert uncorrected[0]["metadata"]["flags"] == ["MISSING_GEOMETRY"]


def test_public_fire_and_zenodo_imports_and_status(client, tmp_path, monkeypatch):
    calfire_json = json.dumps(
        [
            {
                "Type": "Wildfire",
                "UniqueId": "calfire-synth-1",
                "Name": "Synthetic Fire",
                "Started": "2025-06-01T10:00:00Z",
                "Updated": "2025-06-01T12:00:00Z",
                "Latitude": 34.2,
                "Longitude": -118.4,
                "Final": False,
                "Confidence": "high",
            }
        ]
    ).encode()
    firms_csv = (
        b"latitude,longitude,acq_date,acq_time,satellite,confidence\n"
        b"34.25,-118.45,2025-06-01,1830,N20,nominal\n"
    )

    seen_urls = []

    def fake_get(url, timeout=60):
        seen_urls.append(url)
        if "IncidentApi" in url:
            return httpx.Response(
                200, content=calfire_json, request=httpx.Request("GET", url)
            )
        return httpx.Response(200, content=firms_csv, request=httpx.Request("GET", url))

    monkeypatch.setattr(sources.httpx, "get", fake_get)
    monkeypatch.setenv("FIRMS_MAP_KEY", "synthetic-test-key")

    assert client.post(BASE + "/import/public/calfire", json={}).status_code == 200
    assert (
        client.post(BASE + "/import/public/calfire", json={"day_range": 2}).status_code
        == 422
    )
    assert client.post(BASE + "/import/public/firms", json={}).status_code == 200
    assert seen_urls[-1].endswith("/2")
    assert (
        client.post(BASE + "/import/public/firms", json={"day_range": 5}).status_code
        == 200
    )
    assert seen_urls[-1].endswith("/5")
    assert (
        client.post(BASE + "/import/public/firms", json={"day_range": 6}).status_code
        == 422
    )
    fires = client.get(BASE + "/fires").json()
    assert fires["count"] == 2
    assert fires["valid_count"] == 2
    assert all(row["mode"] == "context" for row in fires["records"])
    assert client.get(BASE + "/lfmc/observations").json()["count"] == 0

    nc_path = tmp_path / "zenodo.nc"
    with netCDF4.Dataset(nc_path, "w") as ds:
        ds.createDimension("n", 1)
        ds.createDimension("pair", 2)
        ds.createDimension("metric", 4)
        ds.createVariable("NMRI_Mat_Mean", "f8", ("n",))[:] = [0.22]
        ds.createVariable("latlon_Mat", "f8", ("n", "pair"))[:] = [[34.0, -118.0]]
        ds.createVariable("corr_VOD_L_Mat", "f8", ("pair", "n", "metric"))[0, 0, 0] = (
            0.41
        )

    monkeypatch.setattr(sources, "fetch_public", lambda *a, **kw: nc_path)
    zres = client.post(BASE + "/import/public/zenodo_nmri", json={})
    assert zres.status_code == 200, zres.text

    status = client.get(BASE + "/sources/status").json()
    assert status["zenodo_nmri"]["status"] == "complete"
    assert status["zenodo_nmri"]["latest_timestamp"] is not None

    nmri = client.get(BASE + "/nmri/history?source=zenodo_nmri").json()
    assert nmri["count"] == 1
    assert nmri["valid_count"] == 0

    field_headers = _register(client, "lfmc-scale", "field")
    lfmc_payload = json.loads((FIXTURES / "synthetic_lfmc_sample.json").read_text())
    assert (
        client.post(
            BASE + "/ingest/lfmc/sample", headers=field_headers, json=lfmc_payload
        ).status_code
        == 200
    )
    corr = client.get(
        BASE
        + "/analysis/nmri-lfmc?site_id=zenodo_nmri:zenodo-0&species=chamise&allow_unknown=true"
    ).json()
    assert corr["matched_count"] == 0
    assert corr["status"] == "INSUFFICIENT_MATCHED_OBSERVATIONS"


def test_vehicle_adapter_missing_requirements_and_session_antenna(client):
    fixture = json.loads((FIXTURES / "synthetic_vehicle_capabilities.json").read_text())
    tokens = {}
    for profile in fixture["profiles"]:
        reg = schemas.Registration(**profile)
        adapter = vehicle.UnverifiedVehicleAdapter(reg)
        cap = adapter.capabilities()
        with pytest.raises(NotImplementedError):
            adapter.read_session()
        if profile["device_id"].endswith("unsupported"):
            assert cap["capability"] == "UNSUPPORTED"
            assert "documented_interface" in cap["report"]["missing_requirements"]
            assert "antenna_configuration" in cap["report"]["missing_requirements"]
            assert "vehicle_metadata:make" in cap["report"]["missing_requirements"]
        res = client.post(BASE + "/devices/register", json=profile)
        assert res.status_code == 201, res.text
        tokens[profile["device_id"]] = {
            "Authorization": "Bearer " + res.json()["token"],
            "X-Device-ID": profile["device_id"],
        }

    caps = {
        row["device_id"]: row
        for row in client.get(BASE + "/vehicles/capabilities").json()
    }
    assert caps["synthetic-veh-unsupported"]["capability"] == "UNSUPPORTED"
    assert caps["synthetic-veh-pvt"]["capability"] == "PVT_ONLY"
    assert (
        "raw_field:cn0_dbhz"
        in caps["synthetic-veh-pvt"]["report"]["missing_requirements"]
    )
    assert caps["synthetic-veh-raw"]["capability"] == "RAW_OBSERVABLES"
    assert caps["synthetic-veh-raw"]["report"]["missing_requirements"] == []

    start = datetime(2025, 6, 1, 18, 0, tzinfo=UTC)
    records = [
        {
            "time": (start + timedelta(seconds=15 * i)).isoformat(),
            "lat": 34.0,
            "lon": -118.0,
            "speed_mps": 0.0,
            "uncertainty_m": 2.5,
            "satellite": {
                "constellation": "GPS",
                "prn": 7,
                "signal": "L1CA",
                "frequency_hz": 1575420000,
                "cn0_dbhz": 41.0,
                "elevation": 30.0,
                "azimuth": 120.0,
            },
        }
        for i in range(21)
    ]
    res = client.post(
        BASE + "/ingest/vehicle/batch",
        headers=tokens["synthetic-veh-raw"],
        json={
            "batch_id": "veh-park-5m",
            "session_id": "park-5m",
            "mode": "historical",
            "moving": False,
            "window_minutes": 5,
            "records": records,
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["antenna_location"] == "roof-sharkfin-synthetic"
    assert res.json()["window_minutes"] == 5

    sessions = client.get(BASE + "/vehicles/sessions").json()
    assert len(sessions) == 1
    assert sessions[0]["summary"]["antenna_location"] == "roof-sharkfin-synthetic"
    assert "lat" not in json.dumps(sessions[0])

    too_short = client.post(
        BASE + "/ingest/vehicle/batch",
        headers=tokens["synthetic-veh-raw"],
        json={
            "batch_id": "veh-short",
            "session_id": "short",
            "mode": "historical",
            "moving": False,
            "window_minutes": 5,
            "records": records[:2],
        },
    )
    assert too_short.status_code == 422


def test_simulation_api_isolation(client):
    payload = {
        "devices": 5,
        "visits_per_day": 2,
        "days": 3,
        "minutes": 10,
        "distribution": "clustered",
        "stations": 16,
        "seed": 42,
    }
    first = client.post(BASE + "/analysis/simulate", json=payload)
    second = client.post(BASE + "/analysis/simulate", json=payload)
    assert first.status_code == 200, first.text
    assert first.json() == second.json()
    assert first.json()["mode"] == "SIMULATED"
    assert all(row["mode"] == "SIMULATED" for row in first.json()["observations"])

    demo = client.post(
        BASE + "/analysis/crowdsourcing/demo", json={"days": 6, "seed": 42}
    )
    assert demo.status_code == 200, demo.text
    demo_body = demo.json()
    assert demo_body["mode"] == "SIMULATED_BENCHMARK"
    assert demo_body["synthetic"] is True
    assert demo_body["target"] == "full_midday_corrected_db"
    for key in ("5", "10", "20"):
        ev = demo_body["evaluations"][key]
        assert ev["status"] == "OK"
        assert ev["training_dates"] and ev["testing_dates"]
        assert set(ev["training_dates"]).isdisjoint(ev["testing_dates"])
        assert len(ev["test_series"]) == ev["mlp"]["count"]

    sites_body = client.get(BASE + "/sites").json()
    assert sites_body["crs"] == "EPSG:4326"
    assert sites_body["count"] == 0
    assert client.get(BASE + "/observations/history").json()["count"] == 0
    assert client.get(BASE + "/vehicles/sessions").json() == []


def test_sse_events_stream_and_cursor_resumption(api_app):
    application, token = api_app

    async def collect(query_string=b"after=0", extra_headers=()):
        disconnect = asyncio.Event()
        chunks = []

        async def receive():
            await disconnect.wait()
            return {"type": "http.disconnect"}

        async def send(message):
            if message["type"] == "http.response.body" and message.get("body"):
                text = message["body"].decode("utf-8")
                chunks.append(text)
                if ": keepalive" in text:
                    disconnect.set()

        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": BASE + "/events/stream",
            "raw_path": (BASE + "/events/stream").encode(),
            "query_string": query_string,
            "headers": [
                (b"authorization", ("Bearer " + token).encode()),
                *extra_headers,
            ],
            "client": ("127.0.0.1", 12345),
            "server": ("127.0.0.1", 8000),
        }
        await application(scope, receive, send)
        return "".join(chunks)

    with TestClient(
        application, headers={"Authorization": "Bearer " + token}
    ) as client:
        headers = _register(client, "lfmc-sse", "field")
        lfmc_payload = json.loads((FIXTURES / "synthetic_lfmc_sample.json").read_text())
        res = client.post(
            BASE + "/ingest/lfmc/sample", headers=headers, json=lfmc_payload
        )
        assert res.status_code == 200, res.text

        streamed = asyncio.run(collect(b"after=0"))
        assert "id: 1\nevent: data-update\n" in streamed
        assert '"moisture_percent": 80.0' in streamed

        resumed = asyncio.run(
            collect(b"after=0", extra_headers=[(b"last-event-id", b"1")])
        )
        assert "id: 1\n" not in resumed
        assert ": keepalive" in resumed


def test_pbo_fixture_parsing():
    rows = list(
        parse_public(
            "pbo_h2o", FIXTURES / "synthetic_pbo_h2o_zzzz_v1.csv", site_id="zzzz"
        )
    )
    assert len(rows) == 2
    assert rows[0]["site_id"] == "zzzz"
    assert rows[0]["lon"] == -118.0
    assert rows[0]["quality"] is True
    assert rows[1]["quality"] is False


def test_alembic_upgrade_downgrade_and_check(tmp_path):
    env = os.environ.copy()
    env["DATABASE_URL"] = "sqlite:///" + (tmp_path / "alembic_smoke.db").as_posix()
    env["ADMIN_TOKEN"] = "a" * 32
    repo_root = Path(__file__).resolve().parent.parent
    for args in (
        ["upgrade", "head"],
        ["downgrade", "base"],
        ["upgrade", "head"],
        ["check"],
    ):
        proc = subprocess.run(
            [sys.executable, "-m", "alembic", *args],
            cwd=repo_root,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, f"alembic {args} failed: {proc.stderr}"
