# Phase 2 Development Handoff & Multi-Agent Coordination

## Active Branch & Baseline
- **Active Development Branch**: `phase3/us-landforms-and-specialties` (merged into `main`)
- **Prior Milestones**: Phase 2 (`16acb2d`, `gh-pages` `8eab145`) + Codex public-context scheduled refresh (`f7926a5`)
- **Phase 3 Upgrade**:
  - Unified deterministic U.S. procedural terrain generator (`frontend/src/game/engine/RegionGenerator.ts`) converting any U.S. `(lat, lon)` coordinate into a deterministic seed, tectonic relief/water heightfield, biome canopy, water-avoiding MST road graph, fixed stations, and 3 blind-spot dry anomaly pockets.
  - 5 curated U.S. Landform Campaign Levels (`Lv 1·CA Santa Barbara`, `Lv 2·CA Sierra Nevada Tahoe Basin`, `Lv 3·CO Front Range Canyons`, `Lv 4·OR Columbia River Gorge`, `Lv 5·AZ Mogollon Sky Islands`) + interactive click-anywhere U.S. Map & Random Region generator modal (`UsRegionSelectorModal.tsx`).
  - Distinct vehicle data-support specialties integrated directly into GNSS epoch & coverage math: Aurora Sedan (`Coverage & Freshness`), Boreal SUV (`Moisture Precision` 1.45× SNR), Canyon Pickup (`Canyon Sat-Lock` 10° mask & 65% multipath reduction), Drift EV (`Uncertainty Scout` +38% Δσ/epoch at lowest cost), Evergreen Van (`PVT_ONLY`), Foothill Compact (`UNSUPPORTED`).

## Phase 5 — Core Gameplay Depth & Tactical Systems
- **Continuous Diurnal Fuel-Drying Evolution (`EnvironmentEngine.ts`)**: Frame-rate-invariant afternoon VPD canopy moisture drift (`computeCellDryingRatePctPerMin`, `advanceDiurnalFuelDrying`) modulated by fuel type, landform aridity, and rain-shadow/coastal aspect so un-refreshed early observations grow genuinely stale over time (`staleObservedCells`, `meanDiurnalDriftPct`) and rewind cleanly on Undo.
- **Orbital GNSS Constellation Sky Windows (`ObservationEngine.ts`)**: Deterministic 36-minute orbital cycle (`Nominal Sky Pass`, `Zenith Cluster · Optimal Lock` with `+7.2°` high-angle lock & `+16%` SNR, and `Low-Angle Pass · Canyon Mask` with elevated PDOP & canyon-wall masking for 15° sedans vs 10° Canyon Pickup), surfaced live in the HUD (`Sky · PDOP`), drag preview, and telemetry tab.
- **Multi-Vehicle Co-Observation Synergies & Mobile Outage Relay (`CoverageEngine.ts`, `GameMap.tsx`)**: Pairing complementary `RAW_OBSERVABLES` specialties across adjacent distinct nodes (`25 < dist <= 220`) forms glowing `+22% CAL` cross-calibration links; during fixed-station outages, an open-sky vehicle bridges differential reference matching (`RELAY +25%`) into dark canyon drainages.
- **Cross-Level Campaign Progression, Tactical Directives & Field Tech Lab (`techCatalog.ts`, `progressStore.ts`, `CampaignTechModal.tsx`)**: 3 secondary tactical directives per mission (`Lean Dispatch Reserve`, `Cross-Calibrated Fleet / Outage Relay`, `Surgical QC & Ground-Truth`) award milestone Research Grant Points (`GP`, non-farmable per scenario best) to unlock and freely toggle/refund 4 `SIMULATED CAMPAIGN TECH` upgrades (`L1/L5 Dual-Band Firmware`, `Interagency Volunteer Reserve`, `High-Res b_frame Sky Map`, `Rapid Field Oven-Dry Kit`).
- **Tests**: 20/20 game engine unit tests PASS (`node --test frontend/src/game/tests/simulationEngine.test.ts`), `oxlint` 0 warnings / 0 errors, `build` and `build:judges` pass.

## Phase 4 — Game Depth & Scientific Visualization
- Progressive 5-act Field Operations Dossier (`CampaignBriefingModal.tsx`, `ScenarioNarrative` in `presets.ts`) for all 5 campaign levels, custom U.S. regions and Sandbox.
- Topographic cartography engine (`engine/TerrainContours.ts`): marching-squares contour isolines with index contours and labels, NW hillshade, road water-crossing bridges, exact geo ↔ world projection, haversine distance and compass bearing; latitude-accurate scale bar.
- Live wildfire context projection (`engine/firmsProjection.ts`): NASA FIRMS VIIRS 24h and active (non-finalized) CAL FIRE records projected onto the active region, nearest-hotspot distance/bearing, 100 km counts, and clustered live thermal corridors on the U.S. selector. Contextual only — never alters synthetic moisture truth or implies ignition/spread predictions.
- Telemetry charts (`TelemetryCharts.tsx`): GNSS polar skyplot with elevation mask and QC pass/reject epochs, per-epoch `A_raw` vs `A_corrected` series, and coverage % / mean σ trajectory (`metricsHistory`, restored on undo).
- Guided Judge Demo (`engine/demoFlow.ts`, `DemoDirectorBar.tsx`): 3 tracks (90s pitch, science deep dive, U.S. landforms) with customizable steps and synchronized Auto-Play, executing real `SimulationEngine` actions.
- Fixes: Auto-Play narration/action sync, finalized CAL FIRE records no longer inflate live 24h counts, peak-FRP FIRMS and active CAL FIRE preserved above the 80-marker cap, Gulf Coast / Great Basin state classification, offline `null` live-context results are no longer cached.
- Tests: 16/16 game engine (`node --test frontend/src/game/tests/simulationEngine.test.ts`), 62/62 backend, `oxlint` 0/0, `build` and `build:judges` pass (main bundle ~515 kB triggers Vite's 500 kB advisory only).

## Current Milestone
- **Phase A–F Completed**:
  - `85a2f40` — Modular simulation engine (`frontend/src/game/models/`, `engine/`, `scenarios/`), deterministic seeded Santa Barbara chaparral geography, 15-second GNSS attenuation epoch physics (`A_raw`, `b0`, `b_frame`, `A_corrected`), capability gating (`RAW_OBSERVABLES`, `PVT_ONLY`, `UNSUPPORTED`), Gaussian-covariance uncertainty interpolation, road routing, virtual field verification, transparent 7-dimension scoring, 3-strategy reproducible baseline benchmark, and 8 unit tests.
  - `e9bfaa1` — Original 2.5D Santa Barbara topographic SVG map (`TerrainRenderer`, `CoverageRenderer`, `VehicleRenderer`), 6 bespoke top-down vehicle sprites, 10 environmental layers with colorblind-accessible legends, pointer drag-and-drop + tap + keyboard deployment, Quick Play / Strategy Challenge (Drought & Outage) / Sandbox modes, WebAudio SFX with mute control, IndexedDB progress persistence, and updated Play / Explore / Research / About navigation.
  - `1af906c` — Installable offline PWA (`manifest.webmanifest`, `sw.js`, `pwa.ts`), original generated PNG icons (`180`, `192`, `512`, `512-maskable`, `1024`), Capacitor iOS shell configuration (`frontend/capacitor.config.ts`), Xcode `AppIcon.appiconset`, and `docs/ios_build_guide.md`.
- **Phase G (Active)**: Visual screenshot audit, UX polish fixes (mobile overlay stacking, `Quick Park` anti-double-booking, proper lowercase `σ` notation, compact modal spacing), final regression suite, merge to `main`, GitHub Pages publication, and post-deploy live URL verification.

## Files Owned / Updated in Phase 2
- `frontend/src/game/**` (complete decoupled game engine, rendering, components, audio, storage, styles, and unit tests)
- `frontend/src/Mission.tsx`, `frontend/src/Judges.tsx`, `frontend/src/Layout.tsx`, `frontend/src/main.tsx`, `frontend/src/pwa.ts`
- `frontend/index.html`, `frontend/tsconfig.app.json`, `frontend/vite.judges.ts`, `frontend/capacitor.config.ts`
- `frontend/public/icon.svg`, `frontend/public/manifest.webmanifest`, `frontend/public/sw.js`, `frontend/public/icons/**`
- `frontend/ios/App/App/Assets.xcassets/AppIcon.appiconset/**`
- `docs/development_handoff.md`, `docs/ios_build_guide.md`, `README.md`

## Verified Test Results
- **Game Engine Unit Tests (`node --test frontend/src/game/tests/simulationEngine.test.ts`)**: 8/8 PASS.
- **Backend Regression (`ruff check`, `ruff format --check`, `alembic check`, PostGIS `pytest` `TEST_POSTGIS=1`)**: 62/62 PASS, 0 warnings/errors.
- **Frontend Lint & Builds (`oxlint`, `tsc -b && vite build`, `build:judges`)**: 0 warnings, 0 errors.
- **Real Browser & Offline PWA Audit (Headless Chrome CDP)**:
  - All 7 viewports (`1920×1080`, `1440×900`, `1366×768`, `430×932`, `393×852`, `390×844`, `375×667`): 0 horizontal overflow, interactive map & controls verified.
  - Invalid Pacific Ocean drop rejection, multi-vehicle simultaneous animation, 10-layer switching, Field Team dispatch, Compare vs Random modal, Sandbox controls, all 6 preserved research routes, and real Service Worker offline reload (`navigator.onLine === false`): PASS, 0 console errors, 0 runtime exceptions.

## Known Limitations
- Native iOS Xcode build, signing, and `.ipa` archive generation cannot be executed on Windows; `docs/ios_build_guide.md` documents the macOS/Xcode Capacitor workflow honestly without fabricated binaries.
- Standard iOS Safari / CoreLocation APIs do not expose automotive raw GNSS observables; mobile/iOS builds operate strictly as a simulation and research visualization platform.

## Next Actions
1. Exercise touch drag-and-drop, the FIRMS popover, the Field Tech Lab and the Judge Demo bar on a physical iOS Safari / Android Chrome device.
2. Optionally code-split the game bundle with dynamic `import()` to clear the 500 kB Vite advisory and synchronize `docs/demo_script.md` with the new guided Judge Demo & Tech Lab flow.
