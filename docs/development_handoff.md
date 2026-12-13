# Phase 2 Development Handoff & Multi-Agent Coordination

## Active Branch & Baseline
- **Active Development Branch**: `phase3/us-landforms-and-specialties` (merged into `main`)
- **Prior Milestones**: Phase 2 (`16acb2d`, `gh-pages` `8eab145`) + Codex public-context scheduled refresh (`f7926a5`)
- **Phase 3 Upgrade**:
  - Unified deterministic U.S. procedural terrain generator (`frontend/src/game/engine/RegionGenerator.ts`) converting any U.S. `(lat, lon)` coordinate into a deterministic seed, tectonic relief/water heightfield, biome canopy, water-avoiding MST road graph, fixed stations, and 3 blind-spot dry anomaly pockets.
  - 5 curated U.S. Landform Campaign Levels (`Lv 1·CA Santa Barbara`, `Lv 2·CA Sierra Nevada Tahoe Basin`, `Lv 3·CO Front Range Canyons`, `Lv 4·OR Columbia River Gorge`, `Lv 5·AZ Mogollon Sky Islands`) + interactive click-anywhere U.S. Map & Random Region generator modal (`UsRegionSelectorModal.tsx`).
  - Distinct vehicle data-support specialties integrated directly into GNSS epoch & coverage math: Aurora Sedan (`Coverage & Freshness`), Boreal SUV (`Moisture Precision` 1.45× SNR), Canyon Pickup (`Canyon Sat-Lock` 10° mask & 65% multipath reduction), Drift EV (`Uncertainty Scout` +38% Δσ/epoch at lowest cost), Evergreen Van (`PVT_ONLY`), Foothill Compact (`UNSUPPORTED`).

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
1. Confirm polished desktop/mobile screenshots from second E2E run and commit polish + doc updates.
2. Fast-forward merge `phase2/firewatch-parking-network` into `main`, verify secret hygiene, push `main` and publish updated `dist/judges` to `gh-pages`.
3. Run live post-deployment verification against `https://student2wwwwww-wq.github.io/Wildfire-GNSS-Fuel-Moisture/`.
