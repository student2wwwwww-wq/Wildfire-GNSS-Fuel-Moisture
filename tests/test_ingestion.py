"""Synthetic integration tests. No field observations or API credentials."""

import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.schema import CreateSchema, DropSchema

from app import db, sources
from app.config import Settings
from app.main import create_app
from scripts.gateway import deliver

BASE = "/api/v1"
SITE = {
    "site_id": "synthetic",
    "experiment_id": "trial",
    "lat": 34,
    "lon": -118,
    "model": "UM980",
}
PROTOCOL = {
    "calibration": {
        "id": "synthetic",
        "b0_db": 1.5,
        "frame": [{"az_min": 0, "az_max": 180, "el_min": 0, "el_max": 90, "db": 0.5}],
    }
}
TIME = "2025-06-01T18:00:00Z"
RECORD = {
    "time": TIME,
    "prn": 7,
    "signal": "L1CA",
    "constellation": "GPS",
    "frequency_hz": 1575420000,
    "azimuth": 100,
    "elevation": 25,
    "cn0_dbhz": 46,
    "role": "reference",
}
TEST = {**RECORD, "cn0_dbhz": 39, "role": "test"}
SAMPLE = {
    "time": TIME,
    "mode": "historical",
    "sample_id": "leaf",
    "batch_id": "sample",
    "species": "chamise",
    "lat": 34,
    "lon": -118,
    "fresh_g": 9,
    "dry_g": 5,
    "replicate": 1,
    "method": "synthetic",
    "material": "living",
}


@pytest.fixture
def database_url(tmp_path):
    if os.getenv("TEST_POSTGIS") != "1":
        yield "sqlite:///" + (tmp_path / "research.db").as_posix()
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
def client(tmp_path, database_url):
    token = secrets.token_urlsafe(32)
    url = database_url
    config = Settings(database_url=url, raw_dir=tmp_path, admin_token=token)
    engine = db.connect(url)
    db.schema.create_all(engine, checkfirst=False)
    engine.dispose()
    with TestClient(
        create_app(config), headers={"Authorization": "Bearer " + token}
    ) as api:
        yield api


def register(client, kind="um980", **extra):
    result = client.post(
        BASE + "/devices/register",
        json={**SITE, "device_id": kind, "kind": kind, "protocol": PROTOCOL, **extra},
    )
    assert result.status_code == 201, result.text
    return {"Authorization": "Bearer " + result.json()["token"], "X-Device-ID": kind}


def send(client, headers, *rows, batch="B"):
    return client.post(
        BASE + "/ingest/um980/batch",
        headers=headers,
        json={"batch_id": batch, "mode": "historical", "records": rows},
    )


def test_batch_archive_replay_and_analysis(client):
    headers = register(client)
    assert client.get(BASE + "/health").status_code == 200
    assert client.get(BASE + "/devices", headers=headers).status_code == 401
    assert "token_hash" not in client.get(BASE + "/devices").text
    result = send(client, headers, RECORD, TEST)
    assert result.status_code == 200, result.text
    assert result.json()["corrected_count"] == 1
    assert send(client, headers, RECORD, TEST).json() == result.json()
    assert send(client, headers, RECORD).status_code == 409
    assert send(client, headers, RECORD, batch="repeat").status_code == 409
    raw = client.app.state.settings.raw_dir / "sha256" / result.json()["checksum"]
    assert raw.read_bytes() == result.request.content
    pair = client.get(BASE + "/analysis/transmissometry").json()["records"][0]
    assert pair["raw_db"] == 7 and pair["corrected_db"] == 5
    assert client.get(BASE + "/observations/latest").json()["count"] == 2
    for minutes in (5, 10, 20):
        result = client.get(
            BASE
            + f"/analysis/crowdsourcing?site_id=synthetic&experiment_id=trial&mode=historical&minutes={minutes}"
        )
        assert result.json()["windows"][0]["mean_corrected_db"] == 5
    with client.app.state.engine.connect() as c:
        assert c.scalar(select(func.count()).select_from(db.events)) == 1
        assert c.scalar(select(func.count()).select_from(db.windows)) == 3


@pytest.mark.parametrize(
    "change",
    [
        {"prn": 9},
        {"constellation": "GAL"},
        {"signal": "L2"},
        {"frequency_hz": 1227600000},
        {"time": "2025-06-01T18:00:02Z"},
    ],
)
def test_unmatched(client, change):
    assert (
        send(client, register(client), RECORD, {**TEST, **change}).json()[
            "matched_count"
        ]
        == 0
    )
    assert client.get(BASE + "/analysis/transmissometry").json()["count"] == 0


def test_late_pair_and_missing_frame(client):
    headers = register(client)
    assert send(client, headers, RECORD).json()["matched_count"] == 0
    result = send(
        client,
        headers,
        {**TEST, "azimuth": 200, "time": "2025-06-01T18:00:00.9Z"},
        batch="late",
    )
    assert result.json()["matched_count"] == 1
    row = client.get(BASE + "/analysis/transmissometry").json()["records"][0]
    assert row["corrected_db"] is None and not row["quality"]


def test_concurrent_idempotency(client):
    headers = register(client)
    with ThreadPoolExecutor(3) as pool:
        runs = list(
            pool.map(
                lambda _: send(client, headers, RECORD, TEST).json()["run"], range(3)
            )
        )
    assert len(set(runs)) == 1


def test_invalid_archive(client):
    headers = register(client)
    for i, change in enumerate(
        [{"cn0_dbhz": -1}, {"time": "2024-03-01"}, {"prn": 0}, {"elevation": 95}]
    ):
        response = send(client, headers, {**TEST, **change}, batch=str(i))
        assert response.status_code == 422
        key = sha256(response.request.content).hexdigest()
        assert (client.app.state.settings.raw_dir / "sha256" / key).is_file()
    assert client.get(BASE + "/observations/history").json()["count"] == 0
    assert client.get(BASE + "/system/status").json()["um980"]["status"] == "failed"


def test_field_and_statistics(client):
    headers = register(client, "field")
    route = BASE + "/ingest/lfmc/sample"
    result = client.post(route, headers=headers, json=SAMPLE)
    assert result.json()["moisture_percent"] == 80
    assert (
        client.post(
            route, headers=headers, json={**SAMPLE, "batch_id": "bad", "dry_g": 0}
        ).status_code
        == 422
    )
    assert client.get(BASE + "/lfmc/history").json()["records"][0]["value"] == 80
    assert send(client, register(client), RECORD, TEST).status_code == 200
    query = "?site_id=synthetic&species=chamise&experiment_id=trial&allow_unknown=true"
    data = client.get(BASE + "/analysis/gnss-t-lfmc" + query).json()
    assert data["matched_count"] == 1, data
    assert data["status"] == "INSUFFICIENT_MATCHED_OBSERVATIONS"
    assert (
        client.get(BASE + "/analysis/versions").json()[0]["analysis"][
            "field_sample_received"
        ]
        is False
    )
    assert (
        client.get(BASE + "/analysis/nmri-lfmc?site_id=empty&species=chamise").json()[
            "matched_count"
        ]
        == 0
    )


def test_vehicle_optin_and_capability(client):
    headers = register(
        client, "vehicle", opt_in=True, interface="test", fields=["time", "lat", "lon"]
    )
    assert (
        client.get(BASE + "/vehicles/capabilities").json()[0]["capability"]
        == "PVT_ONLY"
    )
    payload = {
        "session_id": "park",
        "batch_id": "v",
        "mode": "historical",
        "moving": False,
        "records": [{"time": TIME, "lat": 34, "lon": -118}],
    }
    path = BASE + "/ingest/vehicle/batch"
    assert client.post(path, json=payload, headers=headers).status_code == 200
    assert "lat" not in client.get(BASE + "/vehicles/sessions").text
    payload["batch_id"] = "bad"
    payload["records"][0]["satellite"] = {
        k: v for k, v in TEST.items() if k not in ("time", "role")
    }
    assert client.post(path, json=payload, headers=headers).status_code == 422
    assert send(client, headers, RECORD).status_code == 403


def test_offline_recovery(tmp_path):
    batch = tmp_path / "one.json"
    batch.write_bytes(b"{}")

    def offline(request):
        raise httpx.ConnectError("offline")

    with httpx.Client(transport=httpx.MockTransport(offline)) as gateway:
        assert not deliver(gateway, tmp_path, "https://test.invalid")
    attempts = []

    def success(request):
        attempts.append(request.content)
        return httpx.Response(
            200, json={"checksum": sha256(request.content).hexdigest(), "batch": "b"}
        )

    with httpx.Client(transport=httpx.MockTransport(success)) as gateway:
        assert deliver(gateway, tmp_path, "https://test.invalid")
        assert deliver(gateway, tmp_path, "https://test.invalid")
    assert attempts == [batch.read_bytes()]


def test_synthetic_import(client, tmp_path, monkeypatch):
    csv = tmp_path / "synthetic.csv"
    csv.write_text(
        "site,latitude,longitude,percent,date,fuel\ntest,34,-118,79,2010-01-01,chamise\n"
        "test,34.5,-118,80,2010-01-02,chamise\n"
    )
    monkeypatch.setattr(sources, "fetch_public", lambda *a, **kw: csv)
    result = client.post(BASE + "/import/lfmc", json={})
    assert result.status_code == 200, result.text
    assert client.get(BASE + "/lfmc/models").json()["count"] == 0
    records = client.get(BASE + "/lfmc/history").json()["records"]
    assert len({row["site_id"] for row in records}) == 2
    sample = records[1]
    assert sample["mode"] == "historical" and sample["value"] == 79


def test_failed_processing_replay(client, monkeypatch):
    from app import processing

    headers = register(client)

    def interrupted(*args):
        raise RuntimeError("interrupted after raw insert")

    with monkeypatch.context() as patch:
        patch.setattr(processing, "match", interrupted)
        assert send(client, headers, RECORD, TEST).status_code == 500
    assert client.get(BASE + "/observations/history").json()["count"] == 0
    assert send(client, headers, RECORD, TEST).json()["corrected_count"] == 1
    with client.app.state.engine.connect() as c:
        assert sorted(c.scalars(select(db.runs.c.status))) == ["complete", "failed"]
        assert c.scalar(select(func.count()).select_from(db.batches)) == 1


def test_timestamp_modes_and_signal_calibration(client):
    headers = register(client)
    assert send(client, headers, RECORD).status_code == 200
    live = client.post(
        BASE + "/ingest/um980/batch",
        headers=headers,
        json={"batch_id": "late", "mode": "live", "records": [TEST]},
    )
    assert live.json()["matched_count"] == 0
    status = client.get(BASE + "/sources/status").json()["um980"]
    assert status["live_stale"] and not status["receipt_stale"]
    data = [{**r, "signal": "L2", "frequency_hz": 1227600000} for r in [TEST, RECORD]]
    result = send(client, headers, *data, batch="another")
    assert result.json()["matched_count"] == 1 and result.json()["corrected_count"] == 0


def test_raw_vehicle(client):
    signal = {k: v for k, v in TEST.items() if k not in ("time", "role")}
    headers = register(
        client,
        "vehicle",
        opt_in=True,
        interface="test",
        fields=["time", "lat", "lon", *signal],
    )
    assert (
        client.get(BASE + "/vehicles/capabilities").json()[0]["capability"]
        == "RAW_OBSERVABLES"
    )
    data = {
        "batch_id": "trip",
        "session_id": "s",
        "mode": "historical",
        "moving": True,
        "records": [
            {
                "lat": 34,
                "lon": -118,
                "time": TIME,
                "satellite": signal,
                "speed_mps": 7,
                "vendor": {"doppler": [10, "Hz"]},
            }
        ],
    }
    r = client.post(BASE + "/ingest/vehicle/batch", headers=headers, json=data)
    assert r.json()["visible_satellites"] == 1
    assert client.get(BASE + "/analysis/gnss-ir").json()["count"] == 0
    assert client.get(BASE + "/analysis/transmissometry").json()["count"] == 0


def test_unsupported_vehicle(client):
    headers = register(client, "vehicle")
    assert (
        client.get(BASE + "/vehicles/capabilities").json()[0]["capability"]
        == "UNSUPPORTED"
    )
    assert (
        client.post(
            BASE + "/ingest/vehicle/batch", headers=headers, json={}
        ).status_code
        == 403
    )


def test_overlapping_model_regions(client, tmp_path, monkeypatch):
    fixture = tmp_path / "synthetic.nc"
    fixture.write_bytes(b"synthetic-region")
    monkeypatch.setattr(sources, "fetch_public", lambda *a, **kw: fixture)

    def model(source, path, **options):
        for lon in [-119, -118]:
            if lon <= options["bbox"][2]:
                yield {
                    "site_id": str(lon),
                    "lat": 34,
                    "lon": lon,
                    "time": TIME,
                    "quality": True,
                    "species": "chamise",
                    "value": 100,
                    "metadata": {"precision": "day"},
                }

    monkeypatch.setattr(sources, "parse_public", model)
    for east in (-118.5, -117.5):
        data = {
            "bbox": [-120, 33, east, 35],
            "start": "2025-06-01",
            "end": "2025-06-02",
        }
        result = client.post(BASE + "/import/public/dryad_model", json=data)
        assert result.json()["count"] == 1
    assert client.get(BASE + "/lfmc/models").json()["count"] == 2
    assert client.get(BASE + "/lfmc/observations").json()["count"] == 0


def test_pbo_history_and_lfmc_match(client, tmp_path, monkeypatch):
    file = tmp_path / "zzzz_v1.csv"
    file.write_text(
        "Synthetic\nFixture\nzzzz\n34,242,0\n\nDate,DOY,VegQual,NMRI\n2025-06-01,152,A,0.2\n"
    )
    monkeypatch.setattr(sources, "fetch_public", lambda *a, **kw: file)
    result = client.post(
        BASE + "/import/public/pbo_h2o", json={"site_id": "zzzz", "good_flags": ["A"]}
    )
    assert result.status_code == 200, result.text
    assert client.get(BASE + "/nmri/latest").json()["records"][0]["quality"]
    headers = register(client, "field")
    assert (
        client.post(
            BASE + "/ingest/lfmc/sample", headers=headers, json=SAMPLE
        ).status_code
        == 200
    )
    query = "?site_id=pbo_h2o:zzzz&species=chamise"
    route = BASE + "/analysis/nmri-lfmc" + query
    assert client.get(route).json()["matched_count"] == 0
    assert client.get(route + "&allow_unknown=true").json()["matched_count"] == 1
    assert (
        client.get(route + "&allow_unknown=true&max_hours=1").json()["matched_count"]
        == 0
    )
