// Deterministic spatial environment generator and dynamic scenario updates.
// Produces a hidden synthetic ground-truth moisture field, spatially correlated
// dry pockets, satellite visibility, and historical fire context weights.

import type {
  DynamicEvent,
  EnvironmentCell,
  FixedStation,
  LandCoverType,
  LandformArchetype,
  SandboxConfig,
  WildfireContextZone,
} from '../models/types.ts'
import {
  CELL_AREA_KM2,
  GRID_COLS,
  GRID_ROWS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  cellCenter,
  elevationAt,
  landCoverAt,
  pointInPolygon,
  worldToGeo,
} from '../scenarios/santaBarbaraMap.ts'
import { SeededRng, clamp, fbm2d } from './prng.ts'

interface DryPocket {
  x: number
  y: number
  radiusX: number
  radiusY: number
  depthPct: number
}

// Explicit scenario assumption: synthetic L-band canopy attenuation shift (dB)
// relative to a 96% reference chaparral moisture baseline.
// This is a simulation assumption for gameplay and NOT a validated real-world LFMC calibration.
export function syntheticMoistureToSignalShiftDb(moisturePct: number): number {
  return Number(((moisturePct - 96) * 0.045).toFixed(3))
}

export function syntheticSignalShiftDbToMoisture(signalShiftDb: number): number {
  return clamp(96 + signalShiftDb / 0.045, 48, 132)
}

/**
 * Deterministic diurnal afternoon VPD drying rate (% synthetic moisture loss per simulated minute).
 * Varies by fuel type, landform aridity, and solar/rain-shadow exposure.
 */
export function computeCellDryingRatePctPerMin(
  landCover: LandCoverType,
  landform: LandformArchetype,
  x: number,
  y: number,
  monitorable: boolean,
): number {
  if (!monitorable) return 0
  let base = 0.042
  if (landCover === 'valley_grass') base = 0.056
  else if (landCover === 'chaparral') base = 0.052
  else if (landCover === 'ridge_rock') base = 0.046
  else if (landCover === 'dense_forest') base = 0.032
  else if (landCover === 'coastal_urban') base = 0.02

  let landformMult = 1.0
  if (landform === 'sky_island_desert') {
    landformMult = 1.22
  } else if (landform === 'river_gorge_cascades') {
    // Cascade rain shadow: east gorge dries much faster than marine west slope
    landformMult = x > 520 ? 1.26 : 0.84
  } else if (landform === 'coastal_chaparral') {
    // Inland south-facing ridges dry faster than coastal marine-layer fringe
    landformMult = y < 310 ? 1.16 : y > 430 ? 0.72 : 1.0
  } else if (landform === 'rocky_front_range') {
    landformMult = x > 480 ? 1.14 : 0.96
  } else if (landform === 'alpine_conifer_basin') {
    landformMult = 0.92
  }

  return Number(clamp(base * landformMult, 0.014, 0.078).toFixed(4))
}

/**
 * Frame-rate-invariant continuous diurnal fuel-moisture drying evolution.
 * Models afternoon vapor-pressure-deficit (VPD) drying so un-refreshed early
 * observations accumulate genuine physical drift over time.
 */
export function advanceDiurnalFuelDrying(
  cells: EnvironmentCell[],
  prevSimMin: number,
  nextSimMin: number,
): void {
  const dt = nextSimMin - prevSimMin
  if (dt <= 0) return
  const midMin = (prevSimMin + nextSimMin) * 0.5
  // Afternoon VPD bell curve peaks mid-window (~T+55m)
  const vpdFactor = 0.72 + 0.46 * Math.sin(clamp(midMin / 115, 0, 1) * Math.PI)

  for (const cell of cells) {
    if (!cell.monitorable || cell.dryingRatePctPerMin <= 0) continue
    const loss = cell.dryingRatePctPerMin * vpdFactor * dt
    const nextMoist = clamp(cell.trueMoisturePct - loss, 46, 126)
    cell.trueMoisturePct = nextMoist
    cell.trueAnomalyScore = Number(clamp((84 - nextMoist) / 24, 0, 1).toFixed(3))
    cell.trueSignalShiftDb = syntheticMoistureToSignalShiftDb(nextMoist)
  }
}

function buildDryPockets(
  seed: number,
  pattern: SandboxConfig['vegetationPattern'],
): DryPocket[] {
  const rng = new SeededRng(seed ^ 0x51f23a9)
  if (pattern === 'coastal_dry_pockets') {
    return [
      { x: 165 + rng.range(-25, 25), y: 270 + rng.range(-25, 25), radiusX: 98, radiusY: 74, depthPct: 30 },
      { x: 595 + rng.range(-30, 30), y: 290 + rng.range(-25, 25), radiusX: 95, radiusY: 72, depthPct: 29 },
      { x: 765 + rng.range(-30, 25), y: 165 + rng.range(-25, 25), radiusX: 105, radiusY: 78, depthPct: 27 },
    ]
  }
  if (pattern === 'ridge_stress') {
    return [
      { x: 205 + rng.range(-20, 20), y: 235 + rng.range(-20, 20), radiusX: 108, radiusY: 66, depthPct: 31 },
      { x: 635 + rng.range(-25, 25), y: 215 + rng.range(-20, 20), radiusX: 112, radiusY: 70, depthPct: 32 },
      { x: 855 + rng.range(-25, 20), y: 275 + rng.range(-25, 25), radiusX: 92, radiusY: 75, depthPct: 26 },
    ]
  }
  // Default chaparral_gradient: three distinct blind-spot stress zones across west ridge, central canyon, and NE basin
  return [
    { x: 168 + rng.range(-22, 22), y: 262 + rng.range(-20, 20), radiusX: 96, radiusY: 72, depthPct: 29 },
    { x: 618 + rng.range(-24, 24), y: 245 + rng.range(-22, 22), radiusX: 98, radiusY: 76, depthPct: 31 },
    { x: 770 + rng.range(-25, 25), y: 148 + rng.range(-20, 20), radiusX: 102, radiusY: 74, depthPct: 28 },
  ]
}

export function generateEnvironmentCells(
  seed: number,
  fireZones: WildfireContextZone[],
  pattern: SandboxConfig['vegetationPattern'] = 'chaparral_gradient',
  satScale = 1,
): EnvironmentCell[] {
  const pockets = buildDryPockets(seed, pattern)
  const cells: EnvironmentCell[] = []

  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const index = row * GRID_COLS + col
      const center = cellCenter(col, row)
      const geo = worldToGeo(center.x, center.y)
      const landCover = landCoverAt(center.x, center.y)
      const elevationM = elevationAt(center.x, center.y)
      const monitorable = landCover !== 'ocean' && landCover !== 'water_reservoir'

      // Smooth spatially correlated base field using multi-octave value noise
      const nx = (center.x / WORLD_WIDTH) * 3.8
      const ny = (center.y / WORLD_HEIGHT) * 2.6
      const macroNoise = fbm2d(nx, ny, seed + 17, 3) // 0..1

      // Base moisture varies realistically by biome and elevation
      let baseMoisture = 95
      if (landCover === 'dense_forest') baseMoisture = 104
      else if (landCover === 'chaparral') baseMoisture = 93
      else if (landCover === 'valley_grass') baseMoisture = 89
      else if (landCover === 'coastal_urban') baseMoisture = 102
      else if (landCover === 'ridge_rock') baseMoisture = 86

      // Gentle coastal marine-layer moisture gradient + correlated noise
      const marineBonus = center.y > 380 ? 7 : 0
      let moisture = baseMoisture + marineBonus + (macroNoise - 0.5) * 24

      // Apply spatially correlated dry-stress pockets
      for (const p of pockets) {
        const dx = (center.x - p.x) / p.radiusX
        const dy = (center.y - p.y) / p.radiusY
        const d2 = dx * dx + dy * dy
        if (d2 < 3.6) {
          moisture -= p.depthPct * 1.18 * Math.exp(-d2 * 1.05)
        }
      }

      const trueMoisturePct = monitorable ? Number(clamp(moisture, 50, 126).toFixed(1)) : 100
      const trueAnomalyScore = monitorable
        ? Number(clamp((84 - trueMoisturePct) / 24, 0, 1).toFixed(3))
        : 0

      // Satellite visibility depends on terrain relief + canopy density + orbital pass
      const terrainBlock = landCover === 'ridge_rock' ? 0.04 : landCover === 'dense_forest' ? 0.24 : 0.1
      const baseSatVis = clamp((0.92 - terrainBlock - (elevationM > 700 ? 0.05 : 0)) * satScale, 0.35, 0.98)

      // Historical wildfire context weight (purely contextual)
      let fireWeight = 0
      for (const z of fireZones) {
        if (pointInPolygon(center, z.points)) {
          fireWeight = Math.max(fireWeight, z.year >= 2020 ? 0.9 : 0.65)
        }
      }

      cells.push({
        col,
        row,
        index,
        x: center.x,
        y: center.y,
        lat: geo.lat,
        lon: geo.lon,
        areaKm2: CELL_AREA_KM2,
        landCover,
        monitorable,
        elevationM,
        initialTrueMoisturePct: trueMoisturePct,
        dryingRatePctPerMin: computeCellDryingRatePctPerMin(
          landCover,
          'coastal_chaparral',
          center.x,
          center.y,
          monitorable,
        ),
        trueMoisturePct,
        trueAnomalyScore,
        trueSignalShiftDb: syntheticMoistureToSignalShiftDb(trueMoisturePct),
        estimatedMoisturePct: null,
        uncertainty: 1.0,
        freshness: 0,
        observed: false,
        observedByStation: false,
        observedByVehicle: false,
        vehicleContribution: 0,
        validEpochCount: 0,
        lastObservedSimMin: null,
        satelliteVisibility: Number(baseSatVis.toFixed(2)),
        priorityScore: 0,
        fireContextWeight: fireWeight,
        inspected: false,
        inspectionConfirmedAnomaly: null,
      })
    }
  }

  return cells
}

/** Updates time-varying orbital satellite visibility across all grid cells. */
export function updateSatelliteVisibilityField(
  cells: EnvironmentCell[],
  simMinute: number,
  satScale = 1,
): void {
  const orbitPhase = (simMinute / 180) * Math.PI * 2
  for (const cell of cells) {
    if (!cell.monitorable) continue
    const canopyPenalty =
      cell.landCover === 'dense_forest'
        ? 0.22
        : cell.landCover === 'chaparral'
          ? 0.11
          : cell.landCover === 'coastal_urban'
            ? 0.09
            : 0.04
    const passMod =
      0.08 * Math.sin(orbitPhase + cell.col * 0.19) + 0.05 * Math.cos(orbitPhase * 1.4 - cell.row * 0.22)
    cell.satelliteVisibility = Number(clamp((0.88 - canopyPenalty + passMod) * satScale, 0.3, 0.99).toFixed(2))
  }
}

/** Applies triggered dynamic environmental events (drought waves, drying shifts, station outages). */
export function applyDynamicEvent(
  event: DynamicEvent,
  cells: EnvironmentCell[],
  stations: FixedStation[],
): void {
  if (event.kind === 'station_outage' && event.targetStationId) {
    for (const st of stations) {
      if (st.id === event.targetStationId) {
        st.online = false
        st.statusLabel = 'Offline · Telemetry Outage'
      }
    }
    return
  }

  if (event.kind === 'drought_wave') {
    const delta = event.moistureDeltaPct ?? -5.5
    for (const cell of cells) {
      if (!cell.monitorable) continue
      const factor = cell.landCover === 'chaparral' || cell.landCover === 'valley_grass' ? 1.15 : 0.75
      cell.trueMoisturePct = Number(clamp(cell.trueMoisturePct + delta * factor, 48, 126).toFixed(1))
      cell.trueAnomalyScore = Number(clamp((84 - cell.trueMoisturePct) / 26, 0, 1).toFixed(3))
      cell.trueSignalShiftDb = syntheticMoistureToSignalShiftDb(cell.trueMoisturePct)
    }
    return
  }

  if (event.kind === 'sundowner_pocket' && event.epicenter) {
    const delta = event.moistureDeltaPct ?? -14
    for (const cell of cells) {
      if (!cell.monitorable) continue
      const dist = Math.hypot(cell.x - event.epicenter.x, cell.y - event.epicenter.y)
      if (dist < 175) {
        const w = Math.exp(-(dist * dist) / (2 * 82 * 82))
        cell.trueMoisturePct = Number(clamp(cell.trueMoisturePct + delta * w, 48, 126).toFixed(1))
        cell.trueAnomalyScore = Number(clamp((84 - cell.trueMoisturePct) / 26, 0, 1).toFixed(3))
        cell.trueSignalShiftDb = syntheticMoistureToSignalShiftDb(cell.trueMoisturePct)
      }
    }
  }
}
