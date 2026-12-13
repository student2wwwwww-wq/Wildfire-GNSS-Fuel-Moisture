# 2–3 Minute Live Demonstration Script

## Public recording route (2 minutes 40 seconds)

Open the [public demo](https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/) before recording. Show only the browser. The following is a recording plan, not a submitted video.

| Time | Screen and narration |
|---|---|
| 0:00–0:25 | Field map. After the headlines, a crew still has to choose where to sample foliage. Toggle fire context off to reveal the spacing of monitoring sites. |
| 0:25–0:55 | Identify related work. NASA FIRMS tracks active fires, PBO H2O provides fixed-station GNSS products, and Varga and Jones publish fuel moisture data. Explain the gap in comparing nearby measurements and trying out additional stops. |
| 0:55–1:30 | Evidence. Show zero strict matches. Switch to 2 km and explain that the preset also permits missing metadata. Show 245 historical matched days and how r drops from 0.664 to 0.351 after monthly centering. |
| 1:30–2:00 | Mission. Park at North Ridge twice for five minutes each in a fresh game. Explain that the shift is synthetic and triggers a proposed field check. |
| 2:00–2:25 | Simulation lab. Switch between fleet presets and point to changes in coverage. Explain the reconstruction target is a signal in dB. |
| 2:25–2:40 | Hardware. Show the planned dual-receiver test. Identify the prior research concept, the software built during the event, and assistance from ChatGPT, Codex, Gemini and Antigravity. |

## Alternative local walkthrough

Target length: **2 min 45 sec**  
Live URLs: Frontend `http://127.0.0.1:5173/` · Backend API `http://127.0.0.1:8000/api/v1/health`

## Pre-Flight Checklist (30 seconds before demo)

1. Confirm Docker Compose `db` and `api` are `healthy` (`docker compose ps`).
2. Confirm Vite dev server is running (`http://127.0.0.1:5173/`).
3. Close `.env` and any terminal tabs showing credentials; never display tokens on screen.
4. Confirm the `NMRI–LFMC Analysis` page starts in strict default mode (`1,000 m`, `allow_unknown = false`, `0` matches).

---

## Timed Walkthrough

### 0:00 – 0:30 · Problem Framing ("After the headlines.") & Live Overview (`/`)
- **Open**: `http://127.0.0.1:5173/`
- **Say**: *"After the headlines fade from a Southern California wildfire, chaparral fuel moisture is still mostly tracked by manual, destructive oven-dry sampling. We built the GNSS Wildfire Intelligence Platform to test whether passive L-band GNSS microwave signals—ground transmissometry, GNSS-IR NMRI, and future crowdsourced vehicles—can provide continuous, reproducible vegetation water intelligence."*
- **Show**:
  - Point to the **live PostGIS dataset cards** (42,458 EarthScope PBO H2O daily NMRI rows across 13 stations, 9,657 Dryad living-foliage LFMC samples, 712 isolated Dryad modeled grid rows, 138 live NASA FIRMS VIIRS NOAA-20 hotspots, and 545 CAL FIRE context incidents).
  - Point to the amber **UM980 Dual-Receiver Acquisition (`PLANNED · HARDWARE PENDING`)** banner: honestly state that the Raspberry Pi + dual UM980 ingestion, same-satellite pairing, and $b_0$/$b_{\text{frame}}$ correction pipeline passes 62/62 automated tests on synthetic fixtures, while live field logs and calibration captures are still pending.

### 0:30 – 1:25 · Interactive Crowdsourcing Demo Lab (`/crowdsourcing`) — *Priority 1*
- **Open**: Click **Crowdsourcing Lab** (`http://127.0.0.1:5173/crowdsourcing`).
- **Say**: *"Because real vehicle OEM feeds are not deployed yet, every experiment here is explicitly badged `SIMULATED` and executes our real backend algorithms in memory without writing a single fake row to PostgreSQL."*
- **Show (Part 1 — Multi-Vehicle Coverage Simulator)**:
  - Click the **Sparse Rural (10 cars · Uniform)** preset, then switch to **Suburban Commuters (35 cars · Clustered)** and click a bright cell on the spatial lattice heatmap.
  - Point out how station coverage %, repeat-visit rate %, and the daily cumulative coverage chart react live from `POST /api/v1/analysis/simulate`, and adjust a slider briefly to show the parameter-change notice before re-running.
- **Show (Part 2 — 5 / 10 / 20-Minute Short-Window MLP Reconstruction)**:
  - Scroll to the **Synthetic UM980 Paired Attenuation** plot ($A_{\text{raw}}$ drifting with satellite geometry vs. calibrated $A_{\text{corrected}}$) and the **5 / 10 / 20-Minute Cross-Day RMSE Comparison** bar chart.
  - Explain: *"The 8-unit MLP targets the corrected full-midday GNSS indicator in dB—not direct LFMC—evaluated on held-out future dates to prevent temporal leakage. Across 5-, 10-, and 20-minute parking windows, geometry calibration and the MLP reduce reconstruction RMSE from ~2.4 dB (fixed-sector raw baseline) down to ~0.04–0.06 dB on this synthetic benchmark."*

### 1:25 – 2:05 · Real Historical NMRI–LFMC Correlation (`/analysis`) — *Priority 2*
- **Open**: Click **NMRI–LFMC Analysis** (`http://127.0.0.1:5173/analysis`).
- **Show Step 1 (Strict Default Policy)**:
  - Point out the initial screen (`pbo_h2o:ctdm` × `chamise`, `1,000 m`, `allow_unknown=false`): it returns **`INSUFFICIENT_MATCHED_OBSERVATIONS` (`0` matched days)**—proving the engine refuses to fabricate correlations across unvalidated distances or missing metadata.
- **Show Step 2 (Exploratory 2 km Sensitivity)**:
  - Click **Exploratory 2 km (`ctdm` · Chamise)** (matching `docs/mvp_acceptance.md` row 4).
  - Point to the live PostGIS result: **245 matched days** (`1.87 km` separation, latest `2017-09-21`), overall Pearson $r = 0.664$, Spearman $\rho = 0.618$, and **monthly-centered anomaly $r = 0.351$**—explicitly distinguishing seasonal co-variation from within-month dynamics, with the 79% Chamise line clearly marked as a region/species-specific literature reference rather than a universal fire-danger threshold.

### 2:05 – 2:30 · Geospatial Context Map (`/map`) — *Priority 3*
- **Open**: Click **Geospatial Map** (`http://127.0.0.1:5173/map`).
- **Show**:
  - Toggle the real PostGIS layers: 13 blue PBO H2O GNSS-IR stations, 33 green Dryad LFMC field sites, 138 red NASA FIRMS VIIRS N20 hotspots, and optional amber CAL FIRE incidents.
  - Click the dashed purple link connecting `pbo_h2o:ctdm` and `bitter_canyon_castaic` (`1,869.96 m`) and note that wildfire detections provide context only—never LFMC ground truth or ignition forecasts.

### 2:30 – 2:50 · Planned UM980 & Vehicle GNSS Readiness (`/hardware`) & Honest Close
- **Open**: Click **UM980 & Vehicle** (`http://127.0.0.1:5173/hardware`).
- **Say**: *"Everything here is built for scientific reproducibility: immutable SHA-256 raw archives, versioned processing runs, strict `RAW_OBSERVABLES` / `PVT_ONLY` / `UNSUPPORTED` vehicle capability gating, and a documented handoff boundary between today's Hackathon MVP and Track B field hardware calibration (`docs/mvp_acceptance.md`)."*
