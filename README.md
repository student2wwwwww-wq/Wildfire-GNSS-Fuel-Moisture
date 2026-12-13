# Wildfire Prevention After the Headlines — Firewatch GNSS

## [▶ Watch the 2-minute demo](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/video/) · [🎮 Play Firewatch in your browser](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/)

No sign-in required. Watch the walkthrough or jump straight into the parking game.

> **Every Car Can Help.** *What if every parked car could help prevent the next wildfire?*

[Explore the evidence](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/#/analysis) · [About the project](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/#/project)

The public edition runs directly in desktop and mobile browsers without a login and installs as an offline-capable **iPhone / mobile PWA** (Safari → Share → Add to Home Screen). Play **5 U.S. Landform Campaign Levels** (Santa Barbara Chaparral CA, Sierra Nevada Conifer Basin CA, Front Range Canyons CO, Columbia River Gorge OR/WA, Mogollon Sky Islands AZ), click anywhere on the **Interactive U.S. Map** (or hit **Random U.S. Region**) to synthesize a deterministic playable landscape from `(lat, lon)`, or experiment in **Sandbox** mode. Deploy 6 bespoke vehicles—each with distinct scientific data-support specialties (**Coverage & Freshness**, **Moisture Precision**, **Canyon Sat-Lock**, **Uncertainty Scout**, `PVT_ONLY`, and `UNSUPPORTED`)—across 10 scientific layers with virtual field verification teams and a reproducible 3-way comparison (Fixed Stations vs. Random Fleet vs. Your Directed Network). Each level opens with a chapter of a 5-act **Field Operations Dossier**; maps render marching-squares elevation contours, hillshade relief and road bridges; the **Fire Context** layer projects live NASA FIRMS VIIRS 24h hotspots and active CAL FIRE incidents onto the current region (context only, never an ignition or spread prediction); per-vehicle **GNSS skyplot**, raw vs. corrected attenuation and network coverage/σ trajectory charts are drawn from the simulated epochs; continuous **diurnal afternoon VPD fuel drying**, **36-minute orbital GNSS sky-pass windows (PDOP / Zenith Lock / Canyon Mask)**, **multi-vehicle cross-calibration & outage relay synergies**, **3 secondary tactical directives**, and a persistent **Field Tech Lab** (Research Grant Points & 4 toggleable GNSS/field upgrades) connect all 5 chapters into a deep strategic campaign; and a **Judge Demo** bar walks presenters through 3 guided tracks by running real engine actions without fabricated telemetry. Explore the [real monitoring map](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/#/map), [MLP simulation lab](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/#/crowdsourcing), [hardware plan](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/#/hardware) and [network overview](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/#/overview). Map layers and analysis filters use a historical PostGIS export. Custom MLP simulations run the Python module in a browser worker using Pyodide 0.27.7. Cached presets use native Python. Numerical results can vary by runtime.

To rebuild the public edition, start the local API and Vite with the populated public archive. From the repository root run `python -m scripts.export_judges`, then `npm --prefix frontend run build:judges`. Review the generated files under `frontend/dist/judges` before publishing. The public edition omits admin access, private hardware feeds, live ingestion and SSE. Use the local setup below for those services.

> **After the headlines.**

[Build timeline and evidence](docs/build_timeline.md) · [Demo recording guide](docs/demo_script.md) · [Mobile PWA & iOS Capacitor guide](docs/ios_build_guide.md) · [Phase 2 development handoff](docs/development_handoff.md)

### Why does this matter?

A field crew with one afternoon to collect foliage samples needs to decide where a visit will add information. A blank area between monitoring sites can hide a change in vegetation moisture. Our demo makes that sampling decision visible and shows where the available measurements cannot support a conclusion.

### Who else is working on it?

We compared [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/) active fire detections, [PBO H2O](https://www.unavco.org/data/gps-gnss/derived-products/pbo-h2o/documentation/documentation.html) fixed-station products and [Varga and Jones on Dryad](https://doi.org/10.5061/dryad.rjdfn2zkw) field and modeled fuel moisture. We looked for a way to check whether nearby observations overlap in space and time, then experiment with extra sampling stops. We did not find that combined workflow in those three resources. This comparison is limited to those sources.

### Why is 24 hours enough?

Start with one historical station and species. Compare two matching policies, then test a parking strategy in a synthetic scenario. The next step is to compare paired receiver observations with field samples collected at the same site.

When active-wildfire media coverage fades, the underlying fuel-moisture monitoring gap remains unresolved. In Southern California chaparral ecosystems, oven-dry Live Fuel Moisture Content (LFMC) sampling is accurate but labor-intensive, destructive, and sparse in space and time. The **GNSS Wildfire Intelligence Platform** investigates whether passive L-band GNSS microwave observations—paired ground-based GNSS Transmissometry (GNSS-T), fixed-site GNSS Interferometric Reflectometry (GNSS-IR / NMRI), and future opt-in automotive crowdsourcing—can help monitor vegetation water conditions continuously between headline wildfire events.

This platform separates **real-time**, **historical**, **modeled**, **published-aggregate**, **wildfire-context**, **planned-hardware**, and **simulated** data across both its database schema and user interface. Fire incidents and satellite hotspots supply contextual awareness only; the platform makes **no** wildfire ignition or spread predictions and does not treat NMRI or GNSS attenuation as direct LFMC measurements.

## Track A (24-Hour Hackathon MVP) vs. Track B (Long-Term Research)

See [docs/mvp_acceptance.md](docs/mvp_acceptance.md) for the full P0/P1 acceptance checklist, long-term scientific criteria, and historical regression baseline.

- **Track A — 24-Hour Hackathon MVP (Working & Verified)**:
  - Authenticated FastAPI backend (`app/`) with PostgreSQL 16 / PostGIS 3.5 and Alembic migrations.
  - Immutable SHA-256 raw archiving, idempotent batch ingestion, QC diagnostics, and replayable SSE event stream.
  - Synthetic fixtures (`tests/fixtures/`) verify UM980 decoding (`OBSVMA`, `OBSVMB`, `SATELLITEA`, `RTCM3 MSM4–7`, `CSV`, `JSONL`), same-satellite reference/test matching, and calibrated attenuation in dB.

    A<sub>corrected</sub> = A<sub>raw</sub> − b<sub>0</sub> − b<sub>frame</sub>(az, el)

  - Real historical public-data ingestion and live PostGIS verification: EarthScope PBO H2O daily NMRI (42,458 rows across 13 stations), Varga & Jones (2026) Dryad field LFMC (9,657 rows) and isolated modeled LFMC (712 rows), Feldman et al. (2026) Zenodo period-mean NMRI (281 rows, excluded from daily matching), CAL FIRE incidents (545 rows), and NASA FIRMS VIIRS NOAA-20 NRT hotspots (138 rows).
  - Spatial-temporal NMRI–LFMC correlation engine enforcing strict 1 km defaults (`INSUFFICIENT_MATCHED_OBSERVATIONS` when unsupported) plus explicit exploratory sensitivity queries.
  - Interactive React dashboard (`frontend/`) featuring live PostGIS status, geospatial map, NMRI–LFMC analysis, planned UM980/vehicle hardware readiness, and an explicitly labeled `SIMULATED` Crowdsourcing Demo Lab (multi-vehicle lattice coverage simulator + 5/10/20-minute lightweight MLP reconstruction benchmark).
- **Track B — Long-Term Research Platform (Extensible Interfaces, Pending Field/External Inputs)**:
  - Live Raspberry Pi 4B + paired Unicore UM980 field captures, open-sky offset b<sub>0</sub>, empty-frame correction b<sub>frame</sub>(az, el), and verified binary `OBSVMB` time codes.
  - Co-located living-foliage field LFMC validation campaigns and independent stationary GNSS-IR arc validation.
  - Automotive OEM raw GNSS integration (`VehicleGnssAdapter` currently defaults to `UNSUPPORTED` via `UnverifiedVehicleAdapter` until vehicle make/model/year and documented OEM access are verified).
  - NASA CDDIS authenticated RINEX downloads + Linux `gnssrefl` conversion (`REFL_CODE`, `ORBITS`, `EXE`), NASA CYGNSS spaceborne GNSS-R product selection (`catalog_only`), and periodic scheduler recovery verification (`scripts/scheduler.py`).

## Prior Research vs. Hackathon Implementation Disclosure

To keep scientific attribution and competition provenance transparent:

- **Pre-existing research concepts and methodology**:
  - The scientific research question, dual-receiver Unicore UM980 + 43 × 50 mm RHCP helical antenna GNSS Transmissometry architecture, open-sky/empty-frame attenuation calibration formulation, and 5/10/20-minute short-window crowdsourcing reconstruction methodology originate from the researcher's prior chaparral fuel-moisture investigation.
  - *Pending researcher confirmation*: Exact prior research dates, pre-existing experimental logs or prototype scripts outside this repository, authorship/collaborator credits, and any publication or manuscript references have not been assumed and remain pending explicit researcher confirmation.
- **New work implemented in this repository during the competition**:
  - Starting from the initial repository commit (`70cbd47`, containing `.gitattributes`), the complete backend package (`app/`), PostgreSQL/PostGIS schema and Alembic revision (`migrations/versions/0001.py`), operational scripts (`scripts/`), synthetic test fixtures (`tests/fixtures/`), 62 automated tests (`tests/`), React/Vite research dashboard (`frontend/`), live public-archive verification imports, and technical documentation (`docs/`) were built and verified in this repository.
- **External public datasets**:
  - All historical LFMC, NMRI, and wildfire records come from attributed public archives (Dryad `10.5061/dryad.rjdfn2zkw`, EarthScope PBO H2O, Zenodo `10.5281/zenodo.23655671`, CAL FIRE, NASA FIRMS). See [docs/source_registry.md](docs/source_registry.md) and [docs/public_formats.md](docs/public_formats.md).

## AI Assistance & Tools Disclosure

AI coding assistants were used during development under the researcher's direction, specifications, and review:

- **ChatGPT / Codex**: Assisted with backend engineering, scientific processing, interface checks, game design and implementation, browser-based simulations, public deployment, verification, and documentation.
- **Gemini** and **Antigravity**: Assisted with repository inspection and specification compliance auditing, targeted backend fixes (`zenodo_nmri` status reporting, `valid_count`, `MISSING_GEOMETRY` QC, `UnverifiedVehicleAdapter`, configurable FIRMS `day_range`, `/api/v1/sites`, `/api/v1/analysis/crowdsourcing/demo`, explicit `EPSG:4326`/device provenance metadata), live NASA FIRMS and Southern California PBO H2O verification imports, building and verifying the React research dashboard and Crowdsourcing Demo Lab, documentation synchronization (`docs/handoff_report.md`, `docs/demo_script.md`), and end-to-end PostgreSQL/PostGIS test execution.
- All scientific goals, hardware parameters, data-integrity rules, API credentials, and approval decisions belong to the human researcher. No synthetic observations were ever misrepresented as real field data.

## Run locally

Use Python 3.12 and a database with PostGIS, or Docker Compose. At the repository root, generate local secrets once. This command creates a new `.env` and fails if one already exists. The values are URL-safe for Compose.

```sh
python -c "import secrets; f=open('.env','x'); print('ADMIN_TOKEN='+secrets.token_hex(32), 'POSTGRES_PASSWORD='+secrets.token_hex(24), sep=chr(10), file=f); f.close()"
docker compose up --build
```

Compose runs Alembic before serving the API on loopback. Check `http://127.0.0.1:8000/api/v1/health`. The [API guide](docs/api_documentation.md) includes a reproducible receiver example. Use the admin token from the local environment for registration and research queries.

To run the local frontend research dashboard (which proxies `/api` to `http://127.0.0.1:8000` using `ADMIN_TOKEN` server-side from `.env` without exposing secrets to the browser):

```sh
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` and follow the 2–3 minute [demo script](docs/demo_script.md).

For native backend development, add `DATABASE_URL` to `.env` using the PostgreSQL URL pattern in [.env.example](.env.example). Use an existing empty development database with PostGIS installed or permission to enable it. Inside an activated Python 3.12 virtual environment run the following commands.

```sh
python -m pip install -r requirements.txt
alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Run `python -m pytest -q` for offline synthetic tests and `ruff check app scripts tests migrations` for linting. Tests use isolated SQLite databases by default. To exercise PostgreSQL/PostGIS in temporary schemas on the running Compose service, run the following from the repository root.

```sh
docker compose exec -T api alembic check
docker compose run --rm --no-deps -e TEST_POSTGIS=1 -v "./tests:/srv/tests:ro" api python -m pytest -q -p no:cacheprovider
```

## Research workflow

```mermaid
flowchart LR
    A[UM980 receiver] --> B[Raw GNSS capture]
    B --> C[Paired transmission loss]
    C --> D[Spatial and temporal matching]
    E[Published NMRI] --> D
    F[Field LFMC measurements] --> D
    I[Fixed satellite arcs] --> J[Reflection metrics]
    J --> G
    C --> G[Backend API]
    D --> G
    E --> G
    G --> H[JSON and event stream]
```

Acquisition preserves receiver output for replay. The [scientific protocol](docs/scientific_methodology.md) defines corrections, units and eligibility. The [analysis guide](docs/analysis.md) describes statistical limits and the short-window reconstruction experiment. Its target is corrected midday attenuation in dB.

## Repository layout

```text
app/                         Canonical Python backend package
  main.py                    FastAPI routes, auth, and SSE stream
  config.py, db.py           Settings and relational PostGIS schema
  schemas.py                 Pydantic v2 validation models
  archive.py, processing.py  SHA-256 receipts, retention and processing runs
  receiver.py, vehicle.py    Instrument adapters and vehicle capability checks
  transmission.py            Same-satellite matching and geometry corrections
  reflectometry.py           RINEX discovery, inspection and fixed GNSS-IR
  public_data.py, sources.py Historical archives and wildfire context feeds
  research.py, analysis.py   Spatial-temporal matching and statistical engine
  crowd.py                   5/10/20-min windows, MLP benchmark and simulator
migrations/                  Alembic database revisions
scripts/                     Pi outbox gateway, scheduler and archive CLIs
frontend/                    React 19 + TypeScript + Vite research dashboard
docs/                        Architecture, protocols, acceptance and demo guide
tests/
  fixtures/                  Small, clearly labeled synthetic test fixtures
  test_*.py                  Synthetic unit, integration, SSE and migration tests
data/
  README.md                  Data formats, metadata and organization
  raw/                       Git-ignored local receiver logs and archive cache
  processed/                 Git-ignored local derived outputs
```

See the [architecture](docs/system_architecture.md), [database schema](docs/database_schema.md), [data dictionary](docs/data_dictionary.md), [receiver formats](docs/receiver.md), [public products](docs/public_formats.md), [source registry](docs/source_registry.md), [vehicle requirements](docs/vehicle_gnss_integration.md), [MVP acceptance baseline](docs/mvp_acceptance.md), [demo script](docs/demo_script.md) and [handoff report](docs/handoff_report.md).

## Data and reproducibility

Preserve the original capture and assign each collection session and processing run a stable ID. Record the UTC timestamp, coordinate reference system (`EPSG:4326`), receiver model/firmware and antenna configuration, experiment conditions, input SHA-256 checksums, parser and processing versions, and parameters so results can be traced back to their inputs. Git ignores `data/raw/` and `data/processed/`. Small, clearly labeled synthetic test fixtures live under `tests/fixtures/`. See the [data guide](data/README.md) for the file layout and metadata requirements.
