# Phase 2 Development Handoff & Multi-Agent Coordination

## Active Branch & Baseline
- **Active Development Branch**: `phase2/firewatch-parking-network`
- **Starting Commit (Baseline on `main`)**: `257eab0` (`Document verified build timeline, related work and public demo walkthrough`)
- **Published Baseline (`origin/gh-pages`)**: `fb7c2ab` (`Publish interactive map, browser simulations, research filters and system views`)
- **Current Work Owner (Game Engine, Interactive Map, Modes, PWA/iOS)**: Antigravity
- **Observed Concurrent Workspace Activity (Codex)**:
  - Observed uncommitted edits on `frontend/src/Layout.tsx`, `frontend/src/Analysis.tsx`, `frontend/src/Map.tsx`, and untracked `frontend/src/stationSummary.json`, `scripts/station_summary.sql`.
  - To prevent conflicting edits, Antigravity is building all new Phase 2 game architecture inside isolated directories (`frontend/src/game/**`, `frontend/public/icons/**`, `frontend/public/manifest.webmanifest`, `frontend/public/sw.js`, `frontend/capacitor.config.ts`, `docs/ios_build_guide.md`) and will only integrate shell/navigation changes (`App.tsx`, `Layout.tsx`, `index.html`, `vite.judges.ts`) after reviewing the latest disk state and coordinating cleanly.
  - All Git commits from Antigravity will explicitly stage only Antigravity-owned files (never `git add -A`) to avoid mixing in-flight edits.

## Current Milestone
- **Phase A — Audit and Baseline**: Completed.
  - Confirmed public GitHub repository (`HTTP 200`) and live GitHub Pages deployment (`HTTP 200`).
  - Audited live deployment across all 7 routes (`#/`, `#/map`, `#/analysis`, `#/crowdsourcing`, `#/hardware`, `#/overview`, `#/project`) with Headless Chrome CDP: 0 console errors, 0 failed network requests, 0 horizontal overflow; identified current `Mission.tsx` limitations (static 5-spot illustration, single visible car, no pan/zoom/drag-and-drop, no environmental field or uncertainty model, no field team dispatch, no multi-mode gameplay or PWA/offline support).
- **Next Active Milestone**: **Phase B & C — Modular Simulation Engine, Deterministic Santa Barbara Scenarios, Scientific Fields & Field Inspection** (`frontend/src/game/models/`, `frontend/src/game/engine/`, `frontend/src/game/scenarios/`, `frontend/src/game/tests/`).

## Files Being Actively Owned / Edited by Antigravity
- `docs/development_handoff.md`
- `frontend/src/game/**` (new modular game engine, models, scenarios, rendering, UI components, audio, persistence, and tests)
- `frontend/public/manifest.webmanifest`, `frontend/public/sw.js`, `frontend/public/icons/**`
- `frontend/capacitor.config.ts`, `docs/ios_build_guide.md`

## Completed Functionality
- Phase A live deployment and repository audit completed.
- Branch `phase2/firewatch-parking-network` created from `257eab0`.

## Test Results
- Live GitHub Pages CDP audit (`2026-12-12 17:43 PST`): 7/7 routes rendered, 0 runtime exceptions, 0 failed requests.

## Known Limitations
- Windows host cannot compile, code-sign, or package native iOS `.ipa` binaries via Xcode; Phase F will deliver full mobile web, installable offline PWA, Capacitor configuration, native icon assets, and honest Xcode/TestFlight build documentation.
- Concurrent changes in `frontend/src/Analysis.tsx` (default `maxDistanceM` / `allowUnknown`) will be verified against `docs/mvp_acceptance.md` (strict 1 km default) during Phase G integration audit.

## Next Actions
1. Build `frontend/src/game/models/` and `frontend/src/game/engine/` with deterministic seeded environmental fields, 15-second GNSS epoch simulation (`A_raw`, `b0`, `b_frame`, `A_corrected`), capability gating (`RAW_OBSERVABLES` / `PVT_ONLY` / `UNSUPPORTED`), spatial uncertainty interpolation, road routing, field verification, scoring, and reproducible baseline comparison (Fixed Stations vs Random Fleet vs Player Fleet).
2. Add comprehensive automated engine tests and commit Milestone 1.
3. Build interactive 2.5D topographic Santa Barbara map, custom vehicle sprites, drag-and-drop + touch/keyboard deployment, 10 map layers, and game modes (Quick Play, Strategy Challenge, Sandbox).
4. Add PWA manifest, offline Service Worker, icons, and Capacitor iOS scaffolding.
5. Run full browser verification across all 7 required desktop/mobile viewports and 25 gameplay behaviors before merging and updating GitHub Pages.
