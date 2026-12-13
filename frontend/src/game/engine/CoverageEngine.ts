// Spatial coverage, uncertainty-weighted interpolation, freshness decay,
// and priority field-inspection recommendation engine.
//
// Mathematical assumptions (documented for scientific transparency):
// 1. Each observation source (fixed GNSS-IR station or valid vehicle session)
//    influences surrounding grid cells via an isotropic Gaussian covariance kernel:
//      k(d) = exp(-d^2 / (2 * L^2))
//    with characteristic correlation length L_station ~ 96 world units (~3.5 km)
//    and L_vehicle ~ 84 world units (~3.0 km).
// 2. Observation precision increases with sqrt(validEpochs) and receiver quality,
//    subject to diminishing returns when repeat visits overlap the same footprint.
// 3. Posterior cell uncertainty follows variance reduction:
//      u(cell) = 1 / (1 + totalPrecision(cell))
//    Cells with u(cell) >= 0.88 remain explicitly UNOBSERVED (estimatedMoisturePct = null)
//    so missing measurements are never displayed as low moisture or fire risk.
// 4. Freshness decays exponentially with observation age (half-life ~ 180 sim min).

import type {
  EnvironmentCell,
  FieldInspectionRecord,
  FixedStation,
  NetworkMetrics,
  ObservationSession,
  RoadNode,
  SessionImpact,
  SynergyLink,
  TechUpgradeId,
  Vec2,
  VehicleSpecialtyId,
  VehicleState,
} from '../models/types.ts'
import { syntheticSignalShiftDbToMoisture } from './EnvironmentEngine.ts'
import { clamp } from './prng.ts'

const OBSERVABLE_UNCERTAINTY_THRESHOLD = 0.78
const VEHICLE_KERNEL_LENGTH = 56 // ~2.0 km localized vehicle spatial support
const STATION_KERNEL_LENGTH = 68 // ~2.5 km fixed-station footprint
const FRESHNESS_HALF_LIFE_MIN = 180
const DRY_ANOMALY_THRESHOLD_SCORE = 0.48 // trueMoisturePct <= ~72.5%

interface WeightedSource {
  x: number
  y: number
  precision: number
  inferredMoisturePct: number
  freshness: number
  fromVehicle: boolean
  validEpochs: number
  observedAtMin: number
  kernelLength: number
}

interface FleetSynergyEvaluation {
  links: SynergyLink[]
  nodeBonusByNodeId: Map<string, number>
  relayPoints: Vec2[]
  outageRelayActive: boolean
}

function collectEligibleSessions(
  sessions: ObservationSession[],
  vehicles: VehicleState[],
  simMinute: number,
  maxAgeMin = 80,
): ObservationSession[] {
  const all: ObservationSession[] = [...sessions]
  for (const v of vehicles) {
    if (v.activeSession && v.activeSession.validEpochs > 0) {
      all.push(v.activeSession)
    }
  }
  return all.filter((s) => {
    if (s.capability !== 'RAW_OBSERVABLES' || s.validEpochs < 4) return false
    const obsMin = s.completedAtSimMin ?? simMinute
    return simMinute - obsMin <= maxAgeMin
  })
}

/**
 * Evaluates multi-vehicle co-observation synergies:
 *  1. Cross-Calibration Synergy: Two complementary RAW_OBSERVABLES specialties parked at
 *     distinct nearby nodes (25 < dist <= 220 world units) cross-calibrate local covariance (+22% Δσ).
 *  2. Mobile Outage Relay: When a fixed station is offline, an open-sky vehicle bridges
 *     differential reference matching to backcountry canyon vehicles (+25% Δσ).
 */
export function computeFleetSynergies(
  stations: FixedStation[],
  sessions: ObservationSession[],
  vehicles: VehicleState[],
  nodesById: Map<string, RoadNode>,
  simMinute: number,
): FleetSynergyEvaluation {
  const specByVehId = new Map(vehicles.map((v) => [v.id, v.spec]))
  const eligible = collectEligibleSessions(sessions, vehicles, simMinute, 85)

  // Latest active/recent specialty & vehicle name per distinct road node
  const nodePresence = new Map<
    string,
    { node: RoadNode; specialty: VehicleSpecialtyId; vehicleName: string; validEpochs: number }
  >()
  for (const s of eligible) {
    const node = nodesById.get(s.nodeId)
    const spec = specByVehId.get(s.vehicleId)
    if (!node || !spec) continue
    const prev = nodePresence.get(node.id)
    if (!prev || s.validEpochs >= prev.validEpochs) {
      nodePresence.set(node.id, {
        node,
        specialty: spec.specialty,
        vehicleName: spec.name,
        validEpochs: s.validEpochs,
      })
    }
  }

  // Open-sky mobile reference relay points (within 380 units of any online fixed station)
  const onlineStations = stations.filter((st) => st.online)
  const offlineStations = stations.filter((st) => !st.online)
  const relayNodes: Array<{ node: RoadNode; vehicleName: string }> = []
  for (const entry of nodePresence.values()) {
    if (entry.node.horizonClearance < 0.78 || entry.validEpochs < 6) continue
    const nearOnline = onlineStations.some(
      (st) => Math.hypot(entry.node.x - st.x, entry.node.y - st.y) <= 380,
    )
    if (nearOnline) {
      relayNodes.push({ node: entry.node, vehicleName: entry.vehicleName })
    }
  }

  const links: SynergyLink[] = []
  const nodeBonusByNodeId = new Map<string, number>()
  const entries = Array.from(nodePresence.values())

  const boostNode = (nodeId: string, mult: number) => {
    nodeBonusByNodeId.set(nodeId, Math.max(nodeBonusByNodeId.get(nodeId) ?? 1, mult))
  }

  // 1. Cross-Calibration Synergy links between distinct nearby nodes with different specialties
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i]
      const b = entries[j]
      if (a.specialty === b.specialty) continue
      const dist = Math.hypot(a.node.x - b.node.x, a.node.y - b.node.y)
      if (dist > 25 && dist <= 220) {
        links.push({
          id: `syn_cal_${a.node.id}_${b.node.id}`,
          kind: 'cross_calibration',
          fromNodeId: a.node.id,
          toNodeId: b.node.id,
          fromX: a.node.x,
          fromY: a.node.y,
          toX: b.node.x,
          toY: b.node.y,
          bonusPct: 22,
          label: `Cross-Calibration (${a.vehicleName} ↔ ${b.vehicleName} · +22% Δσ)`,
        })
        boostNode(a.node.id, 1.22)
        boostNode(b.node.id, 1.22)
      }
    }
  }

  // 2. Outage Reference Relay links when a fixed station is offline
  let outageRelayActive = false
  if (offlineStations.length > 0 && relayNodes.length > 0) {
    for (const entry of entries) {
      const nearOffline = offlineStations.some(
        (st) => Math.hypot(entry.node.x - st.x, entry.node.y - st.y) <= 270,
      )
      if (!nearOffline) continue
      // Find closest open-sky relay node (distinct from entry)
      let bestRelay: { node: RoadNode; vehicleName: string } | null = null
      let bestDist = Infinity
      for (const rn of relayNodes) {
        if (rn.node.id === entry.node.id) continue
        const d = Math.hypot(rn.node.x - entry.node.x, rn.node.y - entry.node.y)
        if (d <= 320 && d < bestDist) {
          bestDist = d
          bestRelay = rn
        }
      }
      if (bestRelay) {
        outageRelayActive = true
        const pairKey = `syn_rel_${bestRelay.node.id}_${entry.node.id}`
        if (!links.some((l) => l.id === pairKey)) {
          links.push({
            id: pairKey,
            kind: 'outage_relay',
            fromNodeId: bestRelay.node.id,
            toNodeId: entry.node.id,
            fromX: bestRelay.node.x,
            fromY: bestRelay.node.y,
            toX: entry.node.x,
            toY: entry.node.y,
            bonusPct: 25,
            label: `Mobile Outage Relay (${bestRelay.vehicleName} → ${entry.node.name} · +25% Δσ)`,
          })
        }
        boostNode(entry.node.id, 1.25)
        boostNode(bestRelay.node.id, 1.15)
      }
    }
  }

  return {
    links,
    nodeBonusByNodeId,
    relayPoints: relayNodes.map((r) => ({ x: r.node.x, y: r.node.y })),
    outageRelayActive,
  }
}

export function evaluateFleetSynergyLinks(
  stations: FixedStation[],
  sessions: ObservationSession[],
  vehicles: VehicleState[],
  nodes: RoadNode[],
  simMinute: number,
): SynergyLink[] {
  const nodesById = new Map(nodes.map((n) => [n.id, n]))
  return computeFleetSynergies(stations, sessions, vehicles, nodesById, simMinute).links
}

export function getActiveMobileRelayPoints(
  stations: FixedStation[],
  sessions: ObservationSession[],
  vehicles: VehicleState[],
  nodes: RoadNode[],
  simMinute: number,
): Vec2[] {
  const nodesById = new Map(nodes.map((n) => [n.id, n]))
  return computeFleetSynergies(stations, sessions, vehicles, nodesById, simMinute).relayPoints
}

function buildObservationSources(
  stations: FixedStation[],
  sessions: ObservationSession[],
  vehicles: VehicleState[],
  nodesById: Map<string, RoadNode>,
  cellsByIndex: Map<number, EnvironmentCell>,
  inspections: FieldInspectionRecord[],
  simMinute: number,
  synergyEval: FleetSynergyEvaluation,
  activeUpgrades: TechUpgradeId[],
): WeightedSource[] {
  const sources: WeightedSource[] = []

  // 1. Online fixed stations supply continuous reference observations within their footprint
  for (const st of stations) {
    if (!st.online) continue
    // Find nearest cell for fixed station reading
    let nearestCell: EnvironmentCell | null = null
    let bestD = Infinity
    for (const c of cellsByIndex.values()) {
      if (!c.monitorable) continue
      const d = Math.hypot(c.x - st.x, c.y - st.y)
      if (d < bestD) {
        bestD = d
        nearestCell = c
      }
    }
    if (!nearestCell) continue
    sources.push({
      x: st.x,
      y: st.y,
      precision: 3.1,
      inferredMoisturePct: nearestCell.trueMoisturePct,
      freshness: 0.96,
      fromVehicle: false,
      validEpochs: 48,
      observedAtMin: simMinute,
      kernelLength: STATION_KERNEL_LENGTH,
    })
  }

  // 2. Completed + in-progress vehicle sessions with valid RAW_OBSERVABLES epochs
  const allSessions: ObservationSession[] = [...sessions]
  for (const v of vehicles) {
    if (v.activeSession && v.activeSession.validEpochs > 0) {
      allSessions.push(v.activeSession)
    }
  }

  // Track repeat visits per node so overlapping visits yield diminishing returns
  const nodeVisitCounts = new Map<string, number>()
  const vehicleSpecById = new Map(vehicles.map((v) => [v.id, v.spec]))

  for (const s of allSessions) {
    if (s.capability !== 'RAW_OBSERVABLES' || s.validEpochs <= 0 || s.meanACorrectedDb === null) {
      continue
    }
    const node = nodesById.get(s.nodeId)
    if (!node) continue
    const spec = vehicleSpecById.get(s.vehicleId)
    const reachMult = spec?.coverageReachMultiplier ?? 1
    const freshMult = spec?.freshnessHalfLifeMultiplier ?? 1
    const skyCalibBoost = activeUpgrades.includes('sky_calibration_map') ? 1.18 : 1.0
    const synergyBoost = synergyEval.nodeBonusByNodeId.get(node.id) ?? 1.0
    const uncGainMult = (spec?.uncertaintyGainMultiplier ?? 1) * skyCalibBoost * synergyBoost

    const priorVisits = nodeVisitCounts.get(s.nodeId) ?? 0
    nodeVisitCounts.set(s.nodeId, priorVisits + 1)

    // Diminishing returns: 1st visit = 1.0x, 2nd = 0.55x, 3rd = 0.34x...
    const repeatFactor = 1 / (1 + priorVisits * 0.82)

    // Convert corrected canopy attenuation back to inferred moisture using node canopy baseline
    const canopyBaseLossDb = 2.6 + node.canopyDensity * 3.8
    const signalShiftDb = s.meanACorrectedDb - canopyBaseLossDb
    const inferredMoisturePct = syntheticSignalShiftDbToMoisture(signalShiftDb)

    const observedAtMin = s.completedAtSimMin ?? simMinute
    const ageMin = Math.max(0, simMinute - observedAtMin)
    const freshness = Math.pow(0.5, ageMin / (FRESHNESS_HALF_LIFE_MIN * freshMult))

    // Precision scales with sqrt(validEpochs) * vehicle uncertainty specialty * synergy * diurnal freshness retention
    const epochStrength =
      Math.sqrt(s.validEpochs) * 0.58 * uncGainMult * repeatFactor * (0.38 + 0.62 * freshness)

    const synergyReachMult = synergyBoost > 1 ? 1.08 : 1.0
    sources.push({
      x: node.x,
      y: node.y,
      precision: epochStrength,
      inferredMoisturePct,
      freshness,
      fromVehicle: true,
      validEpochs: s.validEpochs,
      observedAtMin,
      kernelLength:
        (VEHICLE_KERNEL_LENGTH + Math.min(14, Math.sqrt(s.validEpochs) * 1.15)) *
        reachMult *
        synergyReachMult,
    })
  }

  // 3. Field team verifications act as high-precision direct foliage measurements
  for (const insp of inspections) {
    const ageMin = Math.max(0, simMinute - insp.dispatchedAtSimMin)
    const freshness = Math.pow(0.5, ageMin / (FRESHNESS_HALF_LIFE_MIN * 1.5))
    sources.push({
      x: insp.x,
      y: insp.y,
      precision: 12.0,
      inferredMoisturePct: insp.trueMoisturePct,
      freshness,
      fromVehicle: false,
      validEpochs: 0,
      observedAtMin: insp.dispatchedAtSimMin,
      kernelLength: 56,
    })
  }

  return sources
}

/** Recomputes all visible spatial fields (estimate, uncertainty, freshness, priority) and metrics. */
export function recomputeSpatialFields(
  cells: EnvironmentCell[],
  stations: FixedStation[],
  sessions: ObservationSession[],
  vehicles: VehicleState[],
  nodes: RoadNode[],
  inspections: FieldInspectionRecord[],
  simMinute: number,
  activeUpgrades: TechUpgradeId[] = [],
): NetworkMetrics {
  const nodesById = new Map(nodes.map((n) => [n.id, n]))
  const cellsByIndex = new Map(cells.map((c) => [c.index, c]))
  const synergyEval = computeFleetSynergies(stations, sessions, vehicles, nodesById, simMinute)
  const sources = buildObservationSources(
    stations,
    sessions,
    vehicles,
    nodesById,
    cellsByIndex,
    inspections,
    simMinute,
    synergyEval,
    activeUpgrades,
  )
  const hasOvenKit = activeUpgrades.includes('mobile_oven_kit')

  let monitorableCells = 0
  let observedCells = 0
  let vehicleOnlyOrImprovedCells = 0
  let sumUncertainty = 0
  let sumFreshness = 0
  let sumDiurnalDrift = 0
  let staleObservedCells = 0
  let redundantCells = 0
  let sqErrObserved = 0
  let sqErrFull = 0
  let priorityCellsCount = 0
  let trueAnomaliesTotal = 0

  for (const cell of cells) {
    if (!cell.monitorable) {
      cell.estimatedMoisturePct = null
      cell.uncertainty = 1
      cell.freshness = 0
      cell.observed = false
      cell.priorityScore = 0
      continue
    }

    monitorableCells += 1
    sumDiurnalDrift += Math.max(0, (cell.initialTrueMoisturePct ?? cell.trueMoisturePct) - cell.trueMoisturePct)
    if (cell.trueAnomalyScore >= DRY_ANOMALY_THRESHOLD_SCORE) {
      trueAnomaliesTotal += 1
    }

    let totalPrecision = 0
    let stationPrecision = 0
    let vehiclePrecision = 0
    let weightedMoisture = 0
    let maxFreshness = 0
    let localEpochs = 0
    let lastObs: number | null = null
    let strongSourceCount = 0

    for (const src of sources) {
      const dist = Math.hypot(cell.x - src.x, cell.y - src.y)
      if (dist > src.kernelLength * 2.15) continue
      const k = Math.exp(-(dist * dist) / (2 * src.kernelLength * src.kernelLength))
      const effPrec = src.precision * k
      if (effPrec < 0.04) continue

      totalPrecision += effPrec
      if (src.fromVehicle) vehiclePrecision += effPrec
      else stationPrecision += effPrec

      weightedMoisture += effPrec * src.inferredMoisturePct
      if (k > 0.25) {
        maxFreshness = Math.max(maxFreshness, src.freshness)
        if (lastObs === null || src.observedAtMin > lastObs) lastObs = src.observedAtMin
        if (src.fromVehicle) localEpochs += Math.round(src.validEpochs * k)
        if (effPrec >= 0.45) strongSourceCount += 1
      }
    }

    const uncertainty = Number(clamp(1 / (1 + totalPrecision), 0.06, 1.0).toFixed(3))
    const observed = uncertainty < OBSERVABLE_UNCERTAINTY_THRESHOLD

    cell.uncertainty = uncertainty
    cell.observed = observed
    cell.observedByStation = stationPrecision >= 0.14
    cell.observedByVehicle = vehiclePrecision >= 0.14
    cell.vehicleContribution =
      totalPrecision > 0 ? Number(clamp(vehiclePrecision / totalPrecision, 0, 1).toFixed(3)) : 0
    cell.freshness = observed ? Number(clamp(maxFreshness, 0, 1).toFixed(3)) : 0
    cell.validEpochCount = localEpochs
    cell.lastObservedSimMin = lastObs

    if (observed && totalPrecision > 0) {
      const est = Number(clamp(weightedMoisture / totalPrecision, 48, 130).toFixed(1))
      cell.estimatedMoisturePct = est
      observedCells += 1
      if (cell.observedByVehicle && !cell.observedByStation) {
        vehicleOnlyOrImprovedCells += 1
      }
      if (cell.observedByVehicle && cell.freshness < 0.62) {
        staleObservedCells += 1
      }
      if (strongSourceCount >= 2) {
        redundantCells += 1
      }
      const err = est - cell.trueMoisturePct
      sqErrObserved += err * err
      sqErrFull += err * err
    } else {
      // STRICT: Unobserved cells stay null — never fake a moisture value
      cell.estimatedMoisturePct = null
      const priorErr = 95 - cell.trueMoisturePct
      sqErrFull += priorErr * priorErr
    }

    // Priority field inspection score:
    // High value when observed signals indicate dry chaparral stress AND not yet verified by a field team
    if (cell.inspected) {
      cell.priorityScore = 0
    } else if (cell.estimatedMoisturePct !== null) {
      const drynessThreshold = hasOvenKit ? 88.5 : 86
      const drynessSignal = clamp((drynessThreshold - cell.estimatedMoisturePct) / 26, 0, 1)
      const confidenceFactor = 1 - cell.uncertainty * 0.45
      const vegetationWeight = cell.landCover === 'chaparral' || cell.landCover === 'dense_forest' ? 1.0 : 0.72
      cell.priorityScore = Number(clamp(drynessSignal * confidenceFactor * vegetationWeight, 0, 1).toFixed(3))
    } else {
      // Unobserved cells have low immediate field-dispatch priority (scout with cars first!)
      cell.priorityScore = 0.08
    }

    if (cell.priorityScore >= 0.46) {
      priorityCellsCount += 1
    }

    sumUncertainty += uncertainty
    sumFreshness += cell.freshness
  }

  const allCompletedAndActive = [
    ...sessions,
    ...vehicles.map((v) => v.activeSession).filter((s): s is ObservationSession => s !== null),
  ]
  const validEpochsTotal = allCompletedAndActive.reduce((a, s) => a + s.validEpochs, 0)
  const attemptedEpochsTotal = allCompletedAndActive.reduce((a, s) => a + s.attemptedEpochs, 0)

  const trueAnomaliesConfirmed = inspections.filter((i) => i.confirmedDryAnomaly).length
  const falsePositivesInspected = inspections.filter((i) => !i.confirmedDryAnomaly).length

  const coveragePct = monitorableCells > 0 ? Number(((observedCells / monitorableCells) * 100).toFixed(1)) : 0
  const areaPerCell = cells[0]?.areaKm2 ?? 2.25

  return {
    monitorableCells,
    observedCells,
    coveragePct,
    monitoredAreaKm2: Number((observedCells * areaPerCell).toFixed(1)),
    totalMonitorableAreaKm2: Number((monitorableCells * areaPerCell).toFixed(1)),
    meanUncertainty: monitorableCells > 0 ? Number((sumUncertainty / monitorableCells).toFixed(3)) : 1,
    meanFreshness: observedCells > 0 ? Number((sumFreshness / observedCells).toFixed(3)) : 0,
    spatialRedundancy: observedCells > 0 ? Number((redundantCells / observedCells).toFixed(3)) : 0,
    validEpochsTotal,
    attemptedEpochsTotal,
    observationEfficiency:
      attemptedEpochsTotal > 0 ? Number((validEpochsTotal / attemptedEpochsTotal).toFixed(3)) : 1,
    reconstructionRmse:
      observedCells > 0 ? Number(Math.sqrt(sqErrObserved / observedCells).toFixed(2)) : null,
    fullFieldRmse:
      monitorableCells > 0 ? Number(Math.sqrt(sqErrFull / monitorableCells).toFixed(2)) : 0,
    priorityCellsCount,
    trueAnomaliesTotal,
    trueAnomaliesConfirmed,
    falsePositivesInspected,
    vehicleCoverageGainPct:
      monitorableCells > 0 ? Number(((vehicleOnlyOrImprovedCells / monitorableCells) * 100).toFixed(1)) : 0,
    meanDiurnalDriftPct:
      monitorableCells > 0 ? Number((sumDiurnalDrift / monitorableCells).toFixed(2)) : 0,
    staleObservedCells,
    activeSynergyLinks: synergyEval.links.length,
    outageRelayActive: synergyEval.outageRelayActive,
  }
}

/** Computes a preview of how many new cells / km² a parking deployment would likely add. */
export function estimateDeploymentBenefit(
  node: RoadNode,
  durationMin: number,
  spec: VehicleState['spec'],
  cells: EnvironmentCell[],
  priorVisitsAtNode: number,
): { newCells: number; newAreaKm2: number; diminishingReturnPct: number } {
  if (spec.capability !== 'RAW_OBSERVABLES') {
    return { newCells: 0, newAreaKm2: 0, diminishingReturnPct: 0 }
  }
  const repeatFactor = 1 / (1 + priorVisitsAtNode * 0.82)
  const expectedValid = durationMin * 4 * 0.86
  const radius =
    (VEHICLE_KERNEL_LENGTH + Math.min(14, Math.sqrt(expectedValid) * 1.15)) *
    (spec.coverageReachMultiplier || 1)
  const strength = Math.sqrt(expectedValid) * 0.58 * (spec.uncertaintyGainMultiplier || 1) * repeatFactor

  let newCells = 0
  let totalNearby = 0
  let alreadyCoveredNearby = 0

  for (const cell of cells) {
    if (!cell.monitorable) continue
    const dist = Math.hypot(cell.x - node.x, cell.y - node.y)
    if (dist > radius * 2.15) continue
    const k = Math.exp(-(dist * dist) / (2 * radius * radius))
    const addedPrecision = strength * k
    if (addedPrecision < 0.12) continue
    totalNearby += 1
    if (cell.observed) {
      alreadyCoveredNearby += 1
    } else {
      const currentPrec = 1 / Math.max(0.05, cell.uncertainty) - 1
      const newUnc = 1 / (1 + currentPrec + addedPrecision)
      if (newUnc < OBSERVABLE_UNCERTAINTY_THRESHOLD) {
        newCells += 1
      }
    }
  }

  const areaPerCell = cells[0]?.areaKm2 ?? 2.25
  const diminishingReturnPct =
    totalNearby > 0 ? Math.round((alreadyCoveredNearby / totalNearby) * 100) : 0

  return {
    newCells,
    newAreaKm2: Number((newCells * areaPerCell).toFixed(1)),
    diminishingReturnPct,
  }
}

/** Formats computed before/after network deltas into concrete player-facing impact metrics. */
export function buildSessionImpact(
  session: ObservationSession,
  before: NetworkMetrics,
  after: NetworkMetrics,
  priorVisitsAtNode: number,
): SessionImpact {
  const newCells = Math.max(0, after.observedCells - before.observedCells)
  const newAreaKm2 = Number(Math.max(0, after.monitoredAreaKm2 - before.monitoredAreaKm2).toFixed(1))
  const newPriority = Math.max(0, after.priorityCellsCount - before.priorityCellsCount)
  const repeatFactor = Number((1 / (1 + priorVisitsAtNode * 0.82)).toFixed(2))

  const summaryLines: string[] = []
  if (session.capability === 'PVT_ONLY') {
    summaryLines.push('PVT_ONLY receiver: supports route planning only (0 raw GNSS signal epochs).')
    summaryLines.push('Deploy a RAW_OBSERVABLES vehicle here to reduce environmental uncertainty.')
  } else if (session.capability === 'UNSUPPORTED') {
    summaryLines.push('UNSUPPORTED receiver: hardware lacks documented raw GNSS access (0 epochs).')
  } else {
    summaryLines.push(`New area monitored: +${newAreaKm2.toFixed(1)} km² (${newCells} new cells)`)
    summaryLines.push(`Valid observations: ${session.validEpochs} / ${session.attemptedEpochs} epochs`)
    summaryLines.push(`Coverage: ${before.coveragePct.toFixed(1)}% → ${after.coveragePct.toFixed(1)}%`)
    summaryLines.push(
      `Mean uncertainty: ${before.meanUncertainty.toFixed(2)} → ${after.meanUncertainty.toFixed(2)}`,
    )
    if (newPriority > 0) {
      summaryLines.push(`${newPriority} additional cell${newPriority > 1 ? 's' : ''} recommended for field verification`)
    } else if (priorVisitsAtNode > 0) {
      summaryLines.push(`Repeat visit refined local precision (${Math.round(repeatFactor * 100)}% marginal gain)`)
    }
    if (session.specialtyBonusNote) {
      summaryLines.push(session.specialtyBonusNote)
    }
  }

  return {
    newAreaKm2,
    newlyObservedCells: newCells,
    validEpochs: session.validEpochs,
    attemptedEpochs: session.attemptedEpochs,
    coverageBeforePct: before.coveragePct,
    coverageAfterPct: after.coveragePct,
    uncertaintyBefore: before.meanUncertainty,
    uncertaintyAfter: after.meanUncertainty,
    reconstructionRmseBefore: before.reconstructionRmse,
    reconstructionRmseAfter: after.reconstructionRmse,
    prioritySitesRecommended: newPriority,
    repeatVisitDiminishingFactor: repeatFactor,
    summaryLines,
  }
}
