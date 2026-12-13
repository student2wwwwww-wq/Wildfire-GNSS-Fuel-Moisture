# Backend API v1

Start with the [local setup](../README.md). The base path is `/api/v1`. Fetch the machine-readable schema at `/openapi.json`. Health and schema are public. Send `Authorization: Bearer <ADMIN_TOKEN>` for research reads, registration, analysis, event subscriptions and public imports. Device submissions require their own bearer token and `X-Device-ID`. Terminate TLS before exposing the service outside loopback.

## Paired logger walkthrough

This example uses synthetic test values. Run only in an isolated test database. The two receivers share a registered logger ID. The script reads a local admin secret and keeps the newly issued device token in memory.

```python
import httpx
from dotenv import dotenv_values

base = "http://127.0.0.1:8000/api/v1"
admin = {"Authorization": "Bearer " + dotenv_values(".env")["ADMIN_TOKEN"]}
registration = {
    "device_id": "fixture-pi", "kind": "um980", "model": "UM980",
    "experiment_id": "synthetic-trial", "site_id": "fixture-site",
    "lat": 34, "lon": -118,
    "configuration": {"interval_s": 15, "purpose": "synthetic integration test"},
    "protocol": {"tolerance_s": 1, "calibration": {
        "id": "synthetic-only", "b0_db": 1.5,
        "frame": [{"az_min": 0, "az_max": 180, "el_min": 0, "el_max": 90, "db": 0.5}]
    }}
}
device = httpx.post(base + "/devices/register", headers=admin, json=registration)
device.raise_for_status()
auth = {"X-Device-ID": "fixture-pi", "Authorization": "Bearer " + device.json()["token"]}
signal = {
    "time": "2025-06-01T18:00:00Z", "constellation": "GPS", "prn": 7,
    "signal": "L1CA", "frequency_hz": 1575420000, "azimuth": 100, "elevation": 25
}
batch = {"batch_id": "test-epoch-1", "mode": "historical", "records": [
    {**signal, "role": "reference", "cn0_dbhz": 46},
    {**signal, "role": "test", "cn0_dbhz": 39}
]}
response = httpx.post(base + "/ingest/um980/batch", headers=auth, json=batch)
response.raise_for_status()
print(response.json())
print(httpx.get(base + "/analysis/transmissometry", headers=admin,
                params={"site_id": "fixture-site"}).json())
```

Expect one pair, 7 dB raw and 5 dB corrected. Missing calibration, mismatched calibration channel, missing geometry, and missing or overlapping frame cells leave corrected attenuation null with explicit QC flags. Supply real calibration data and configuration exports before field use. Frame cells include the lower bound and exclude the upper bound except at 90° elevation. Greedy nearest unused matching processes each arriving batch in timestamp order. A later record cannot displace an accepted pair.

## Device submissions

Register using `POST /devices/register`. Save the returned token at issuance. Optionally include `firmware` and `antenna` alongside `model` and `configuration` so every device preserves full hardware provenance. Reusing a site or experiment requires the same location, context and protocol. Change the experiment ID when changing calibration. Use `context` for species, vegetation, site conditions, footprint_m and uncertainty. Match policy settings are described in the [analysis protocol](analysis.md).

| Kind | POST route | Payload in addition to batch_id and mode |
| --- | --- | --- |
| um980 | /ingest/um980/batch | records or base64 files, 1–5000 decoded rows. See [formats](receiver.md). |
| field | /ingest/lfmc/sample | sample_id, species, time, registered lat and lon, fresh_g, dry_g, replicate, method, material (living or post_harvest), optional uncertainty |
| fixed_ir | /ingest/gnss-ir | samples for a single satellite and signal, stationary=true, antenna_height_m and optional azimuth_mask. Omit role from sample records. |
| vehicle | /ingest/vehicle/batch | One complete session with session_id, moving, optional window_minutes and records containing time, lat and lon. Optional speed_mps, heading, uncertainty_m, satellite and vendor values. |

Use mode `live` for a live acquisition system including buffered uploads and `historical` for archived records. Synthetic coverage is generated exclusively on the simulation route. Device timestamps require an explicit zone. Maximum accepted clock lead is 120 seconds. The default body limit is 8 MiB.

A vehicle registration needs opt_in=true, interface, antenna description and a list of documented field names. Declare time, lat and lon for navigation. For raw capability add constellation, prn, signal, frequency_hz and cn0_dbhz. Put satellite measurements in the nested satellite object. Vendor measurements use pairs of value and unit, for example `{"doppler":[-120,"Hz"]}`. See [vehicle integration](vehicle_gnss_integration.md).

## Imports and queries

POST JSON to `/import/public/{source_id}`. Use an empty object for `zenodo_nmri`, `dryad_field`, `calfire`, or `firms` (`firms` defaults to `day_range=2`, configurable from `1` to `5` days so UTC-midnight / PST-afternoon runs still capture recent California detections). The LFMC shortcut `POST /import/lfmc?source_id=dryad_field` accepts the same options. Set archive credentials in the process environment or private local .env. For pbo_h2o supply site_id and a verified good_flags list. For dryad_model select a bounded subset, for example `{"bbox":[-119.9,34.4,-119.8,34.5],"start":"2010-01-01","end":"2010-01-15"}`. The original model file downloads in full. Plan sufficient disk space for both the cache and the archive. See [source attribution](public_formats.md).

| GET routes | Results |
| --- | --- |
| /health, /sources, /system/status, /sources/status | Service version, registry, most recent receipts and live freshness. The default stale threshold is 90 seconds. |
| /sites | WGS84 site catalog with optional `prefix` filter (`pbo_h2o`, `dryad_field`, `dryad_model`, `zenodo_nmri`, `fire`) |
| /devices, /devices/{device_id} | Registered configurations |
| /observations/latest, /observations/history | Normalized receiver data with provenance |
| /vehicles/capabilities, /vehicles/sessions | Capability evidence and session summaries |
| /nmri/latest, /nmri/history | Published values including time precision and eligibility. Filter by source for daily series. |
| /lfmc/observations, /lfmc/history, /lfmc/models | Collected samples on the first two routes, model grid values on the third |
| /analysis/transmissometry, /analysis/gnss-ir | Paired attenuation and independent fixed-site fits |
| /analysis/nmri-lfmc, /analysis/gnss-t-lfmc | Supply site_id and species, plus experiment_id for GNSS-T. Select mode explicitly for live data. MatchPolicy query fields configure screening. |
| /analysis/versions | Persisted automatically triggered analysis revisions |
| /analysis/crowdsourcing | Supply site_id, experiment_id, mode and minutes (5, 10 or 20). POST to the same route with an Experiment body for custom sectors and midday hours. |
| /fires | Contextual fire events with source-specific confidence metadata |
| /events/stream | SSE with monotonically increasing IDs. Resume via Last-Event-ID or after. |

For time series, responses return `crs` (`"EPSG:4326"`), `latest_timestamp`, `count`, `valid_count` (records with `quality=true`), and `records`. Use limit (1–1000), offset, start and end (inclusive zoned times), mode, source, site_id and applicable species or experiment_id filters. Latest queries return rows at the newest timestamp on the requested page. POST `/analysis/simulate` with `{"devices":20,"visits_per_day":2,"minutes":10,"distribution":"clustered","seed":42}` for a repeatable synthetic coverage experiment, or POST `/analysis/crowdsourcing/demo` with `{"days":8,"seed":42}` for a non-persistent `SIMULATED_BENCHMARK` evaluation of 5-, 10-, and 20-minute short-window MLP reconstruction without writing synthetic rows to the database.

## Recovery

Submit identical bytes with the same batch ID to retrieve a receipt or retry failed processing. A conflicting ID or duplicate measurement returns 409. Use a new batch ID for corrected input. Missing credentials return 401, disallowed device access 403, oversized requests 413, invalid input 422 and upstream HTTP errors 502. The database records processing failures and the archive retains their input.

The logger publishes completed JSON files by atomic rename into OUTBOX, default `data/raw/outbox/`. Set API_ORIGIN to the HTTPS origin, DEVICE_ID, DEVICE_TOKEN and DEVICE_KIND. Run `python -m scripts.gateway` on the gateway with httpx installed. The gateway checks response digests before writing acknowledgement files. It retains pending input through outages and restarts. Review 409 and 422 failures locally.

Run one optional `python -m scripts.scheduler calfire --minutes 60` process in the configured backend environment. Add firms as a second source when FIRMS_MAP_KEY is configured. The scheduler retries on the next interval. Other historical sources use explicit imports.
