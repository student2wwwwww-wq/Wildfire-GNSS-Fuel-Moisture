// Scientific GNSS observation epoch simulation (15-second epochs).
// Preserves the core dual-receiver transmissometry attenuation equation:
//   A_raw = C/N0_reference - C/N0_test
//   A_corrected = A_raw - b0 - b_frame(azimuth, elevation)
// Enforces engineering capability gating: RAW_OBSERVABLES vs PVT_ONLY vs UNSUPPORTED.

import type {
  ConstellationWindow,
  EnvironmentCell,
  EpochSample,
  FixedStation,
  ObservationSession,
  ParkingDurationMin,
  QcRejectReason,
  RoadNode,
  TechUpgradeId,
  Vec2,
  VehicleSpec,
} from '../models/types.ts'
import { SeededRng, clamp } from './prng.ts'

export const EPOCH_SECONDS = 15
export const EPOCHS_PER_MINUTE = 60 / EPOCH_SECONDS // 4 epochs per minute

export function expectedEpochsForDuration(durationMin: ParkingDurationMin): number {
  return durationMin * EPOCHS_PER_MINUTE // 5m=20, 10m=40, 20m=80
}

/** Deterministic empty-frame geometric bias b_frame(az, el) in dB. */
export function emptyFrameBiasDb(azimuthDeg: number, elevationDeg: number): number {
  const azRad = (azimuthDeg * Math.PI) / 180
  const elRad = (elevationDeg * Math.PI) / 180
  const bias = 0.55 * Math.cos(azRad - 0.7) * Math.cos(elRad) + 0.35 * Math.sin(2 * elRad)
  return Number(bias.toFixed(3))
}

/**
 * Deterministic orbital GNSS constellation sky-pass cycle (36-minute orbital window).
 * Models alternating Nominal Sky Pass, High-Elevation Zenith Cluster (low PDOP, optimal canyon lock),
 * and Low-Angle Cross-Pass (elevated PDOP, canyon rim occlusion for 15°-mask receivers).
 */
export function evaluateConstellationWindow(
  simMinute: number,
  seed: number,
  satScale = 1,
): ConstellationWindow {
  const cycleMin = 36
  const phaseOffset = (Math.abs(seed) % 9) * 1.1
  const pos = (((simMinute + phaseOffset) % cycleMin) + cycleMin) % cycleMin

  if (pos < 13) {
    const rem = Number(Math.max(0.5, 13 - pos).toFixed(1))
    return {
      phase: 'nominal_pass',
      label: 'Nominal L-Band Sky Pass',
      shortLabel: 'Nominal Sky',
      pdop: Number(clamp(1.92 / Math.max(0.7, satScale), 1.2, 3.4).toFixed(2)),
      elevationOffsetDeg: 0,
      snrMultiplier: 1.0,
      minutesRemaining: rem,
      nextPhaseLabel: `Zenith Pass in ${Math.ceil(rem)}m`,
      tacticalNote: 'Balanced azimuth-elevation spread across paved corridors and foothills.',
    }
  }

  if (pos < 25) {
    const rem = Number(Math.max(0.5, 25 - pos).toFixed(1))
    return {
      phase: 'zenith_cluster',
      label: 'Zenith Cluster · Optimal Lock',
      shortLabel: 'Zenith Lock',
      pdop: Number(clamp(1.34 / Math.max(0.7, satScale), 1.05, 2.5).toFixed(2)),
      elevationOffsetDeg: 7.2,
      snrMultiplier: 1.16,
      minutesRemaining: rem,
      nextPhaseLabel: `Canyon Mask in ${Math.ceil(rem)}m`,
      tacticalNote: '+7° high-angle satellites & +16% SNR — prime window for deep canyons and timber.',
    }
  }

  const rem = Number(Math.max(0.5, cycleMin - pos).toFixed(1))
  return {
    phase: 'canyon_occlusion',
    label: 'Low-Angle Pass · Canyon Mask',
    shortLabel: 'Canyon Mask',
    pdop: Number(clamp(2.78 / Math.max(0.7, satScale), 1.8, 4.2).toFixed(2)),
    elevationOffsetDeg: -6.4,
    snrMultiplier: 0.89,
    minutesRemaining: rem,
    nextPhaseLabel: `Nominal Sky in ${Math.ceil(rem)}m`,
    tacticalNote: 'Steep gorge walls mask 15° sedans — deploy Canyon Pickup (10° mask) or target open ridges.',
  }
}

/** Compute nearest online reference baseline (fixed station or active open-sky mobile relay vehicle). */
function nearestOnlineReferenceDistance(
  node: RoadNode,
  stations: FixedStation[],
  relayPoints?: Vec2[],
): { dist: number; usedMobileRelay: boolean } {
  let bestStation = Infinity
  for (const st of stations) {
    if (!st.online) continue
    const d = Math.hypot(node.x - st.x, node.y - st.y)
    if (d < bestStation) bestStation = d
  }

  let bestRelay = Infinity
  if (relayPoints && relayPoints.length > 0) {
    for (const rp of relayPoints) {
      const d = Math.hypot(node.x - rp.x, node.y - rp.y)
      // Do not count a vehicle as its own relay at distance 0
      if (d > 18 && d < bestRelay) bestRelay = d
    }
  }

  // An open-sky mobile relay bridges differential matching across outage zones (+120 penalty vs fixed pillar)
  const relayEffective = bestRelay < Infinity ? bestRelay + 120 : Infinity
  if (relayEffective < bestStation) {
    return { dist: relayEffective, usedMobileRelay: true }
  }
  return { dist: bestStation, usedMobileRelay: false }
}

export interface EpochSimulationParams {
  seed: number
  sessionId: string
  vehicleId: string
  spec: VehicleSpec
  node: RoadNode
  cell: EnvironmentCell
  stations: FixedStation[]
  durationMin: ParkingDurationMin
  startedAtSimMin: number
  receiverQualityScale: number
  noiseScale: number
  satScale: number
  constellationSeed?: number
  activeUpgrades?: TechUpgradeId[]
  relayPoints?: Vec2[]
}

/** Creates an initialized ObservationSession with zero epochs sampled yet. */
export function createObservationSession(params: EpochSimulationParams): ObservationSession {
  // Specialty bonus summary for player feedback
  let specialtyBonusNote: string | undefined
  if (params.spec.specialty === 'moisture_precision' && params.node.canopyDensity >= 0.4) {
    specialtyBonusNote = 'Moisture Precision Bonus: 1.45× canopy SNR under dense vegetation.'
  } else if (params.spec.specialty === 'canyon_satellites' && params.node.horizonClearance <= 0.84) {
    specialtyBonusNote = 'Canyon Sat-Lock Bonus: 10° elevation tracking & 65% less multipath loss.'
  } else if (params.spec.specialty === 'freshness_coverage') {
    specialtyBonusNote = 'Coverage & Freshness Bonus: +18% spatial sweep & 1.55× recency retention.'
  } else if (params.spec.specialty === 'uncertainty_efficiency') {
    specialtyBonusNote = 'Uncertainty Scout Bonus: +38% precision gain (Δσ) per valid epoch.'
  }

  return {
    id: params.sessionId,
    vehicleId: params.vehicleId,
    vehicleName: params.spec.name,
    capability: params.spec.capability,
    nodeId: params.node.id,
    nodeName: params.node.name,
    durationMin: params.durationMin,
    startedAtSimMin: params.startedAtSimMin,
    completedAtSimMin: null,
    attemptedEpochs: 0,
    validEpochs: 0,
    rejectedEpochs: 0,
    rejectBreakdown: {},
    meanACorrectedDb: null,
    meanARawDb: null,
    meanB0Db: 0.42, // simulated open-sky receiver offset b0 (dB)
    meanBFrameDb: 0,
    meanSatellites: 0,
    specialtyBonusNote,
    samples: [],
    impact: null,
  }
}

/** Generates a single deterministic 15-second GNSS epoch sample. */
export function simulateSingleEpoch(
  params: EpochSimulationParams,
  epochIndex: number,
  simMinute: number,
): EpochSample {
  const epochSeed =
    (params.seed ^
      Math.imul(epochIndex + 1, 2654435761) ^
      Math.imul(Math.round(params.node.x * 13 + params.node.y * 7), 1597334677) ^
      Math.imul(Math.round(params.startedAtSimMin * 4 + 17), 3812015801)) >>>
    0
  const rng = new SeededRng(epochSeed)

  // Orbital satellite geometry shifts smoothly across the parking window, modulated by constellation sky-pass window
  const skyWindow = evaluateConstellationWindow(
    simMinute,
    params.constellationSeed ?? params.seed,
    params.satScale,
  )
  const canyonAmplifier =
    skyWindow.elevationOffsetDeg < 0
      ? 0.55 + (1 - params.node.horizonClearance) * 1.45
      : 1.0
  const windowElevShift = skyWindow.elevationOffsetDeg * canyonAmplifier

  const azimuthDeg = Number(((35 + simMinute * 1.35 + epochIndex * 2.4 + rng.range(-8, 8)) % 360).toFixed(1))
  const rawElevation =
    26 +
    36 * Math.abs(Math.sin((simMinute + epochIndex * 0.25) * 0.065 + params.node.x * 0.005)) +
    (params.node.horizonClearance - 0.8) * 18 +
    windowElevShift +
    rng.range(-5, 5)
  const elevationDeg = Number(clamp(rawElevation, 7, 86).toFixed(1))

  const satVis = clamp(params.cell.satelliteVisibility * params.node.horizonClearance * params.satScale, 0.25, 1)
  const zenithSatBonus = skyWindow.phase === 'zenith_cluster' ? 1 : skyWindow.phase === 'canyon_occlusion' ? -1 : 0
  const satellitesVisible = Math.max(
    2,
    Math.min(12, Math.round(3 + satVis * 7 + zenithSatBonus + rng.gaussian(0, 0.7))),
  )

  // Capability checks: PVT_ONLY and UNSUPPORTED never emit valid raw GNSS attenuation epochs
  if (params.spec.capability === 'PVT_ONLY') {
    return {
      epochIndex,
      simMinute,
      satellitesVisible,
      elevationDeg,
      azimuthDeg,
      cnoReferenceDbHz: 46.5,
      cnoTestDbHz: 0,
      aRawDb: 0,
      b0Db: 0,
      bFrameDb: 0,
      aCorrectedDb: 0,
      valid: false,
      rejectReason: 'CAPABILITY_PVT_ONLY',
    }
  }

  if (params.spec.capability === 'UNSUPPORTED') {
    return {
      epochIndex,
      simMinute,
      satellitesVisible,
      elevationDeg,
      azimuthDeg,
      cnoReferenceDbHz: 46.5,
      cnoTestDbHz: 0,
      aRawDb: 0,
      b0Db: 0,
      bFrameDb: 0,
      aCorrectedDb: 0,
      valid: false,
      rejectReason: 'CAPABILITY_UNSUPPORTED',
    }
  }

  // Reference station C/N0 (open-sky GPS L1 C/A ~ 43–49 dB-Hz)
  const cnoRef = 44.5 + 4.2 * Math.sin((elevationDeg * Math.PI) / 180) + rng.gaussian(0, 0.35)
  const b0Db = Number((0.42 + (1 - params.spec.simulatedReceiverQuality) * 0.6).toFixed(3))
  const bFrameDb = emptyFrameBiasDb(azimuthDeg, elevationDeg)

  const hasDualBand = Boolean(params.activeUpgrades?.includes('dual_band_firmware'))
  const hasSkyCalib = Boolean(params.activeUpgrades?.includes('sky_calibration_map'))

  // True canopy attenuation (baseline canopy loss + moisture-linked shift)
  const canopyBaseLossDb = 2.6 + params.node.canopyDensity * 3.8
  const trueAttenuationDb = canopyBaseLossDb + params.cell.trueSignalShiftDb
  const snrGain = Math.max(0.7, (params.spec.moistureSnrMultiplier || 1) * skyWindow.snrMultiplier)
  const upgradeNoiseMult = hasDualBand ? 0.82 : 1.0
  const effNoise =
    ((params.spec.simulatedNoiseDb / Math.max(0.45, params.receiverQualityScale)) *
      params.noiseScale *
      upgradeNoiseMult *
      (1 + params.node.canopyDensity * 0.45)) /
    snrGain
  const measurementNoise = rng.gaussian(0, effNoise * 0.35)

  // Observed test receiver C/N0 includes b0 hardware offset and b_frame geometry bias
  const aRawDb = trueAttenuationDb + b0Db + bFrameDb + measurementNoise
  const cnoTest = clamp(cnoRef - aRawDb, 18, 52)
  const exactARaw = Number((cnoRef - cnoTest).toFixed(3))
  const aCorrectedDb = Number((exactARaw - b0Db - bFrameDb).toFixed(3))

  // Quality-control screening gates (honoring vehicle canyon/elevation specialty, tech upgrades, and mobile reference relays)
  const refCheck = nearestOnlineReferenceDistance(params.node, params.stations, params.relayPoints)
  const baseElevMask = params.spec.minElevationMaskDeg || 15
  const elevMask = hasDualBand ? Math.max(8, baseElevMask - 2) : baseElevMask
  const mpResist = (params.spec.canyonMultipathResistance ?? 1) * (hasSkyCalib ? 0.75 : 1.0)
  let rejectReason: QcRejectReason | undefined

  if (elevationDeg < elevMask) {
    rejectReason = 'LOW_ELEVATION_GEOMETRY'
  } else if (refCheck.dist > 760 || rng.next() > clamp(params.spec.simulatedAvailability * params.receiverQualityScale, 0.45, 0.99)) {
    rejectReason = 'NO_REFERENCE_MATCH'
  } else if (Math.abs(measurementNoise) > effNoise * 0.95) {
    rejectReason = 'SIGNAL_NOISE_OUTLIER'
  } else if (params.node.canopyDensity > 0.48 && rng.next() < 0.14 * mpResist * params.noiseScale) {
    rejectReason = 'MULTIPATH_OCCLUSION'
  }

  return {
    epochIndex,
    simMinute,
    satellitesVisible,
    elevationDeg,
    azimuthDeg,
    cnoReferenceDbHz: Number(cnoRef.toFixed(2)),
    cnoTestDbHz: Number(cnoTest.toFixed(2)),
    aRawDb: exactARaw,
    b0Db,
    bFrameDb,
    aCorrectedDb,
    valid: !rejectReason,
    rejectReason,
  }
}

/** Appends epochs up to targetEpochCount and updates aggregate session statistics. */
export function advanceSessionEpochs(
  session: ObservationSession,
  params: EpochSimulationParams,
  targetEpochCount: number,
  currentSimMinute: number,
): number {
  const maxEpochs = expectedEpochsForDuration(session.durationMin)
  const clampedTarget = Math.min(maxEpochs, Math.max(session.attemptedEpochs, targetEpochCount))
  let newlyValid = 0

  for (let idx = session.attemptedEpochs; idx < clampedTarget; idx++) {
    const sampleMinute = session.startedAtSimMin + (idx + 1) / EPOCHS_PER_MINUTE
    const sample = simulateSingleEpoch(params, idx, Math.min(currentSimMinute, sampleMinute))
    session.samples.push(sample)
    session.attemptedEpochs += 1
    if (sample.valid) {
      session.validEpochs += 1
      newlyValid += 1
    } else {
      session.rejectedEpochs += 1
      if (sample.rejectReason) {
        session.rejectBreakdown[sample.rejectReason] =
          (session.rejectBreakdown[sample.rejectReason] ?? 0) + 1
      }
    }
  }

  // Recompute session means from valid samples
  if (session.samples.length > 0) {
    const totalSats = session.samples.reduce((acc, s) => acc + s.satellitesVisible, 0)
    session.meanSatellites = Number((totalSats / session.samples.length).toFixed(1))
    const totalBFrame = session.samples.reduce((acc, s) => acc + s.bFrameDb, 0)
    session.meanBFrameDb = Number((totalBFrame / session.samples.length).toFixed(3))
  }

  const validSamples = session.samples.filter((s) => s.valid)
  if (validSamples.length > 0) {
    session.meanARawDb = Number(
      (validSamples.reduce((acc, s) => acc + s.aRawDb, 0) / validSamples.length).toFixed(3),
    )
    session.meanACorrectedDb = Number(
      (validSamples.reduce((acc, s) => acc + s.aCorrectedDb, 0) / validSamples.length).toFixed(3),
    )
    session.meanB0Db = validSamples[0].b0Db
  } else {
    session.meanARawDb = null
    session.meanACorrectedDb = null
  }

  return newlyValid
}
