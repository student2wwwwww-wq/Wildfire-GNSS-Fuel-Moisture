# Backend Handoff & Verification Report

Date: `2026-12-12` (UTC)  
Platform: **GNSS Wildfire Intelligence Platform** (`Wildfire Prevention After the Headlines`)  
Backend Version: `1.0.0`

## 1. Verification Summary

| Check | Command / Target | Result |
| --- | --- | --- |
| Database engine | `postgis/postgis:16-3.5` (`wildfire-gnss-test-db-1`) | Healthy (`PostgreSQL 16.9`, `PostGIS 3.5.2`) |
| Spatial index | `public.sites` (`ix_sites_geog`) | Verified GiST geography index on `(lon, lat)` WGS84 |
| Schema drift check | `docker compose exec -T api alembic check` | `No new upgrade operations detected.` (exit `0`) |
| PostgreSQL/PostGIS tests | `docker compose run --rm --no-deps -e TEST_POSTGIS=1 -v "./tests:/srv/tests:ro" api python -m pytest -v -p no:cacheprovider` | **62 passed, 0 failed** (verified with consolidated `tests/fixtures/`) |
| Local SQLite tests | `.\.venv\Scripts\python.exe -m pytest -q` | **62 passed, 0 failed** |
| Linting & formatting | `ruff check app scripts tests migrations` & `ruff format --check ...` | `All checks passed!`, `29 files already formatted` |
| Live API health & status | `GET /api/v1/health`, `GET /api/v1/sources/status` | `HTTP 200` (33 OpenAPI paths, 20 schemas, explicit `EPSG:4326` CRS) |

### Fixture Consolidation & Architecture Reconciliation

- Kept `app/` as the single canonical Python package (no parallel `src/wildfire_gnss/` package); domain mapping documented in [system_architecture.md](system_architecture.md).
- Consolidated all 6 clearly labeled synthetic test fixtures into [tests/fixtures/](../tests/fixtures/README.md) with byte-for-byte SHA-256 verification before removing the duplicate `data/fixtures/` directory. Single-mount Compose testing (`-v "./tests:/srv/tests:ro"`) now carries `tests/fixtures/` directly without bundling fixtures into the container image.
- Added `Follow this prompt.md` to [.gitignore](../.gitignore) while preserving the local file untouched.
- Added explicit `"crs": "EPSG:4326"` on `/api/v1/sites` and time-series responses, plus optional `firmware` and `antenna` provenance fields on device registration (`devices.configuration`).
- Preserved [mvp_acceptance.md](mvp_acceptance.md) and added the timed 2–3 minute [demo_script.md](demo_script.md).

---

## 2. Verified PostgreSQL/PostGIS Database Inventory

Live row counts queried directly from `wildfire-gnss-test-db-1` (`public` schema):

| Table | Rows | Notes |
| --- | ---: | --- |
| `data_sources` | 14 | Full source registry seeded on startup |
| `sites` | 1,099 | `683` `fire` (`545` `calfire` + `138` `firms`) + `281` `zenodo_nmri` + `89` `dryad_model` + `33` `dryad_field` + `13` `pbo_h2o` |
| `ingestion_batches` | 19 | All `status = complete` (`13` `pbo_h2o`, `2` `firms`, `1` `calfire`, `1` `dryad_field`, `1` `dryad_model`, `1` `zenodo_nmri`) |
| `processing_runs` | 19 | All `version = 1.0.0`, `status = complete` |
| `events` | 19 | Transactional SSE update events matching the 19 batches |
| `quality_control_records` | 0 | No failed batches |
| `nmri_measurements` | 42,739 | `42,458` `pbo_h2o` (`quality=true`) + `281` `zenodo_nmri` (`quality=false`) |
| `lfmc_samples` | 9,657 | `dryad_field` historical living foliage (`quality=true`) |
| `lfmc_model_outputs` | 712 | `dryad_model` bounded subset (`mode=modeled`, kept separate from field LFMC) |
| `fire_events` | 683 | `545` `calfire` + `138` `firms` (`mode=context`, `quality=true`) |
| `correlation_results` | 52 | 13 PBO H2O stations × 4 Dryad species (all `matched_count = 0` under default 1 km policy) |
| `research_experiments`, `devices`, `vehicle_profiles`, `observation_sessions`, `gnss_raw_observations`, `gnss_t_measurements`, `gnss_ir_observations`, `vehicle_observations`, `crowdsourcing_windows` | 0 | Pending live UM980 logger, field LFMC, fixed GNSS-IR, and verified vehicle captures |

---

## 3. Verified Public Data Import Results

### Summary by Data Source (`GET /api/v1/sources/status` Verified)

| Source | Mode | Batches | Rows | Valid (`quality=true`) | Observation Time Span (UTC) | Latest Ingested (UTC) | Verified SHA-256 Digest |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| `dryad_field` | `historical` | 1 | 9,657 | 9,657 | `1990-01-12` to `2019-06-29` | `2026-12-12T20:42:56Z` | `4de77f928aa335d31d9dd038c95ee5e195ceead6e064da6e18c2157288f533ff` |
| `dryad_model` | `modeled` | 1 | 712 | 712 | `2010-01-01` to `2010-01-15` | `2026-12-12T20:48:59Z` | `38ad754e463d61d780cad398ef12584d3d5e0bf54fbf6990feb38010fcd4b58e` |
| `pbo_h2o` | `historical` | 13 | 42,458 | 42,458 | `2007-01-01T12:00Z` to `2017-11-11T12:00Z` | `2026-12-13T00:36:14Z` | Per-station digests recorded in `ingestion_batches` |
| `zenodo_nmri` | `published_aggregate` | 1 | 281 | 0 | `2015-01-01` (2015–2017 period mean) | `2026-12-12T20:42:57Z` | `a00e546d068ce51d0e83da3d01554e354729842cc87c5c3a444198c9eada75a4` |
| `calfire` | `context` | 1 | 545 | 545 | `2026-01-24T22:17Z` to `2026-11-26T23:13Z` | `2026-12-12T20:43:00Z` | `0c0d6aa3b1b6dbc491289a2ab5244c88c72df19bb2d0db242156c73669100ac1` |
| `firms` | `context` | 2 | 138 | 138 | `2026-12-12T10:13Z` to `2026-12-12T21:38Z` | `2026-12-13T00:35:23Z` | `59d9a07b76dbb4c193a0ad30a7f4780920968cb042b289d0e205785c025ed4ae` (`day_range=2`) |

### Dryad Field LFMC Breakdown (`dryad_field`, Varga & Jones 2026 v3)

| Species | Material | Rows | Coordinate-Distinct Sites | Date Range (UTC) |
| --- | --- | ---: | ---: | --- |
| `chamise` | `living` | 6,404 | 33 | `1990-01-12` to `2019-06-29` |
| `chamise_old_growth` | `living` | 1,426 | 15 | `2006-05-01` to `2019-06-29` |
| `sage_black` | `living` | 1,247 | 4 | `1990-01-12` to `2019-06-28` |
| `ceanothus_bigpod` | `living` | 580 | 2 | `1990-01-12` to `2018-11-13` |

### Dryad Modeled LFMC Subset (`dryad_model`)

- Selection parameters persisted in `processing_runs`: `bbox = [-119.9, 34.4, -119.8, 34.5]`, `start = "2010-01-01"`, `end = "2010-01-15"`.
- Imported rows: **712** total across **89** 1 km grid cells (`178` rows each for `chamise`, `chamise_old_growth`, `sage_black`, and `ceanothus_bigpod`), strictly isolated in `lfmc_model_outputs`.

### PBO H2O Daily NMRI Breakdown (`pbo_h2o`, Release 2.5 `valid=1`)

| Station | Latitude | Longitude | Rows (`quality=true`) | Date Range (UTC) | Batch Checksum (SHA-256 prefix) |
| --- | ---: | ---: | ---: | --- | --- |
| `pbo_h2o:ctdm` | 34.516549 | -118.613209 | 3,674 | `2007-01-01` to `2017-11-11` | `861a5405898a` |
| `pbo_h2o:hvys` | 34.441230 | -119.187540 | 3,596 | `2007-01-01` to `2017-11-11` | `02f1c80608fc` |
| `pbo_h2o:p514` | 35.010714 | -120.409748 | 3,120 | `2007-01-01` to `2016-06-30` | `a22e674dee3f` |
| `pbo_h2o:p515` | 34.870553 | -120.239849 | 3,571 | `2007-01-01` to `2017-11-11` | `fc36e22847e7` |
| `pbo_h2o:p516` | 35.106200 | -120.383390 | 2,980 | `2008-07-08` to `2017-11-11` | `00d07a29c5c6` |
| `pbo_h2o:p522` | 35.086611 | -119.536062 | 2,582 | `2008-09-24` to `2016-06-30` | `ccd73745c542` |
| `pbo_h2o:p523` | 35.304449 | -120.860271 | 1,939 | `2007-01-01` to `2012-12-17` | `f4ebb91716da` |
| `pbo_h2o:p525` | 35.425761 | -120.808125 | 3,515 | `2007-01-01` to `2017-11-08` | `6e61341e8ca0` |
| `pbo_h2o:p526` | 35.635973 | -120.869735 | 3,597 | `2007-01-01` to `2017-11-11` | `a27f62a90e03` |
| `pbo_h2o:p528` | 35.327805 | -120.545432 | 3,422 | `2007-01-01` to `2017-11-11` | `f8cf31a01412` |
| `pbo_h2o:tjrn` | 34.483473 | -120.132562 | 3,693 | `2007-01-01` to `2017-11-11` | `cb8f6cc55e80` |
| `pbo_h2o:tost` | 34.247955 | -118.836663 | 3,356 | `2007-08-26` to `2017-11-11` | `719c40239470` |
| `pbo_h2o:uslo` | 35.311803 | -120.661092 | 3,413 | `2007-04-23` to `2017-11-11` | `b521f9ed967e` |

*(Across all UNAVCO/EarthScope sites within 5 km of a Dryad LFMC site, 10 mountain stations—`lomp`, `cirx`, `bbdm`, `rock`, `csst`, `rsvy`, `p519`, `spk1`, `ozst`, `cbhs`—have no PBO H2O file in the archive, leaving `ctdm` at 1.87 km and `hvys` at 4.85 km as the two closest valid PBO H2O stations. Previously inspected regional stations `P505`, `P506`, `P508`, `P511`, `P517`, `P518`, and `P520` contained empty NMRI columns.)*

### Verified NMRI–LFMC Spatial-Temporal Correlation Outcome

- All **52** persisted `correlation_results` runs (13 PBO H2O stations × 4 Dryad field species) under the strict default policy (`max_distance_m = 1000`, `allow_unknown = false`) returned `matched_count = 0` (`INSUFFICIENT_MATCHED_OBSERVATIONS`).
- Direct PostGIS WGS84 `ST_Distance(..., ::geography)` distances for the closest imported pairs:
  - `pbo_h2o:ctdm` ↔ `dryad_field:bitter_canyon_castaic`: **1,869.96 m** (~1.87 km)
  - `pbo_h2o:hvys` ↔ `dryad_field:sisar_canyon_upper_ojai_valley`: **4,853.05 m** (~4.85 km)
  - `pbo_h2o:tjrn` ↔ `dryad_field:refugio`: **6,426.97 m** (~6.43 km)
  - `pbo_h2o:uslo` ↔ `dryad_field:irish_hills`: **7,688.24 m** (~7.69 km)
  - `pbo_h2o:p528` ↔ `dryad_field:parkhill`: **9,123.98 m** (~9.12 km)
  - `pbo_h2o:tost` ↔ `dryad_field:los_robles_thousand_oaks`: **9,446.69 m** (~9.45 km)
- **Exploratory sensitivity query** (`GET /api/v1/analysis/nmri-lfmc?site_id=pbo_h2o:ctdm&species=chamise&max_distance_m=2000&max_hours=24&allow_unknown=true`):
  - Matched **245** daily pairs (`latest_matched_sample = 2017-09-21`): overall Pearson $r = 0.664$ (95% CI $[0.588, 0.729]$), Spearman $\rho = 0.618$, $R^2 = 0.441$, MAE = $15.24$ pp, RMSE = $20.02$ pp.
  - Seasonal breakdown: `MAM` ($n=69, r=0.520$), `JJA` ($n=63, r=0.385$), `DJF` ($n=54, r=0.305$), `SON` ($n=59, r=0.201, p=0.126$).
  - Monthly-centered daily anomalies ($n=245$): $r = 0.351$ (95% CI $[0.236, 0.457]$), $\rho = 0.319$, $R^2 = 0.123$.
  - Time lags: `-7 d` ($n=242, r=0.688$), `+7 d` ($n=234, r=0.676$).
  - *Caveat*: Treated strictly as an exploratory relaxed-distance (2 km) hypothesis test without shared footprint/uncertainty validation, not a calibrated LFMC predictor.
- `zenodo_nmri` (`281` period-mean records) remains stored with `quality = false` and `precision = "period"`, excluded from daily NMRI–LFMC matching.

### NASA FIRMS Real Import Verification (`firms`)

- **Initial check (`day_range=1`)** on `2026-12-13T00:25:56Z`: `batch = 9fb0ce5148684cf08da316a92431e887`, SHA-256 `2b11a44667d05367ecf77651b95fd3d34c545c7ec154856094b91245e41ae697`, `count = 0` (25 minutes past UTC midnight; valid 122-byte CSV header).
- **Updated default (`day_range=2`, configurable `1–5`)** verified on `2026-12-13T00:35:23Z`:
  - `POST /api/v1/import/public/firms` (`{}`) → `HTTP 200`, `batch = bb5a335acf204b05a08945d39f1866c3`, `run = 61ff4aa3dc5b470fb0ff7bc3c09a15fe`, `checksum = 59d9a07b76dbb4c193a0ad30a7f4780920968cb042b289d0e205785c025ed4ae`, `mode = "context"`.
  - **Newly added rows**: **138** valid VIIRS NOAA-20 NRT active-fire hotspot detections (`2026-12-12T10:13:00Z` to **`2026-12-12T21:38:00Z`**).
  - **Verification queries**: `GET /api/v1/fires?source=firms` → `HTTP 200` (`latest_timestamp = 2026-12-12T21:38:00+00:00`); `GET /api/v1/sources/status` (`firms`) → `status = "complete"`, `latest_timestamp = "2026-12-12T21:38:00+00:00"`.
  - Source isolation confirmed: `calfire` remains at `545` rows (`latest_timestamp = 2026-11-26T23:13:34Z`).

---

## 4. Pending / Unresolved Sources & Operational Blockers

| Item | Current Status (`sources/status`) | Required Next Input |
| --- | --- | --- |
| `um980` | `no_receipts` (`live_stale = true`) | Live Raspberry Pi 4B + paired UM980 captures, open-sky $b_0$, empty-frame $b_{\text{frame}}(\text{az}, \text{el})$, verified `OBSVMB` binary time codes |
| `field` | `no_receipts` (`live_stale = true`) | Researcher living-foliage LFMC sample uploads co-located with GNSS sites |
| `fixed_ir` | `no_receipts` (`live_stale = true`) | Stationary rising/setting GNSS-IR arc uploads with surveyed antenna height |
| `vehicle` | `no_receipts` (`live_stale = true`) | Vehicle make, model, year, antenna placement, opt-in consent, and verified OEM interface (`UnverifiedVehicleAdapter` reports `missing_requirements` until verified) |
| `firms` | `complete` (`138` live VIIRS NOAA-20 detections ingested with `day_range=2`, latest `2026-12-12T21:38:00Z`) | Optional: run `scripts/scheduler.py firms --minutes 60` for ongoing periodic sync |
| `nasa_cddis` | `no_receipts` | NASA Earthdata Login + CDDIS authorization (CMR discovery `HTTP 200`; direct archive `HTTP 403/401`); optional `gnssrefl` conversion requires Linux + `REFL_CODE`/`ORBITS`/`EXE` |
| `earthscope_rinex` | `no_receipts` | Standalone RINEX inspection verified (`p5151800.16d.Z`, 15 s S1/S2); conversion pending `gnssrefl` Linux environment |
| `nasa_cygnss` | `no_receipts` (`catalog_only`) | Spaceborne GNSS-R product selection (kept separate from ground GNSS-IR and GNSS-T) |
| `NAMRL` / Figshare | Unverified / unspecified | Official dataset URL or DOI required before adding an adapter |

---

## 5. Repository & Governance Notes

- **Frontend**: Research dashboard and interactive Crowdsourcing Demo Lab built under `frontend/` (React 19 + TypeScript + Vite 8 + Recharts + React-Leaflet), verified with `oxlint` (`0 warnings, 0 errors`), `tsc -b && vite build`, and zero secret leaks in `frontend/dist/`. Local dev server (`http://127.0.0.1:5173`) proxies `/api` to `http://127.0.0.1:8000` with server-side `ADMIN_TOKEN` injection from `.env`. UM980 dual-receiver acquisition is explicitly badged `PLANNED · HARDWARE PENDING`; all crowdsourcing simulations and 5/10/20-min MLP benchmarks are explicitly badged `SIMULATED` / `SYNTHETIC BENCHMARK` and write zero rows to PostgreSQL.
- **Git**: No commits, staging, pushes, or history edits were performed.
- **Reproducibility**: All 19 imported batches preserve immutable SHA-256 originals, receipts, processing run parameters, and SSE replay events. See [mvp_acceptance.md](mvp_acceptance.md), [demo_script.md](demo_script.md), [source_registry.md](source_registry.md), [public_formats.md](public_formats.md), and [api_documentation.md](api_documentation.md) for detailed acceptance baselines, endpoints, and citations.
