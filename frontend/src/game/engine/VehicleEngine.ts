// Original fictional vehicle catalog with distinct scientific data-support specialties,
// capability definitions, road routing, and region-aware placement validation.
// All sensing characteristics are explicitly marked as simulation assumptions.

import type {
  ConstellationWindow,
  DropValidation,
  EnvironmentCell,
  GeneratedRegionMetadata,
  ObservationSession,
  ParkingDurationMin,
  RoadEdge,
  RoadNode,
  TechUpgradeId,
  VehicleArchetypeId,
  VehicleSpec,
  VehicleState,
} from '../models/types.ts'
import { estimateDeploymentBenefit } from './CoverageEngine.ts'
import { expectedEpochsForDuration } from './ObservationEngine.ts'
import { isPointInRegionBuilding, sampleRegionLandCover } from './RegionGenerator.ts'

export const VEHICLE_CATALOG: Record<VehicleArchetypeId, VehicleSpec> = {
  aurora_sedan: {
    archetype: 'aurora_sedan',
    name: 'Aurora Sedan',
    code: 'A',
    tagline: 'Fast highway commuter specialized in wide coverage & temporal freshness',
    bodyColor: '#3B82B6',
    accentColor: '#9ED4F5',
    capability: 'RAW_OBSERVABLES',
    specialty: 'freshness_coverage',
    specialtyLabel: 'Coverage & Freshness',
    specialtyBonusSummary: '+18% spatial reach, 1.55× freshness retention, fastest highway transit',
    dataAffinities: { coverage: 96, moisture: 70, satellites: 74, uncertainty: 72 },
    coverageReachMultiplier: 1.18,
    freshnessHalfLifeMultiplier: 1.55,
    moistureSnrMultiplier: 1.0,
    canyonMultipathResistance: 1.0,
    minElevationMaskDeg: 15,
    uncertaintyGainMultiplier: 1.0,
    simulatedReceiverQuality: 0.87,
    simulatedNoiseDb: 1.9,
    simulatedAntennaConfig: 'Simulated roof-glass RHCP patch (L1 C/A)',
    simulatedAvailability: 0.91,
    volunteerAvailabilityLabel: 'High commuter availability',
    travelSpeedUnitsPerMin: 38,
    deploymentCost: 5,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: false,
    capabilityNote:
      'RAW_OBSERVABLES (simulated): Coverage & Freshness specialist — sweeps broad paved corridors and keeps data fresh longer.',
  },
  boreal_suv: {
    archetype: 'boreal_suv',
    name: 'Boreal SUV',
    code: 'B',
    tagline: 'All-weather foothill volunteer specialized in canopy moisture precision',
    bodyColor: '#E56B3C',
    accentColor: '#FFD1B8',
    capability: 'RAW_OBSERVABLES',
    specialty: 'moisture_precision',
    specialtyLabel: 'Moisture Precision',
    specialtyBonusSummary: '1.45× canopy moisture SNR & tighter RMSE under forest/chaparral + 4×4',
    dataAffinities: { coverage: 78, moisture: 98, satellites: 82, uncertainty: 84 },
    coverageReachMultiplier: 1.04,
    freshnessHalfLifeMultiplier: 1.1,
    moistureSnrMultiplier: 1.45,
    canyonMultipathResistance: 0.72,
    minElevationMaskDeg: 14,
    uncertaintyGainMultiplier: 1.12,
    simulatedReceiverQuality: 0.93,
    simulatedNoiseDb: 1.45,
    simulatedAntennaConfig: 'Simulated roof-rack 43×50 mm RHCP helical',
    simulatedAvailability: 0.94,
    volunteerAvailabilityLabel: 'Frequent trailhead visitor',
    travelSpeedUnitsPerMin: 28,
    deploymentCost: 7,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: true,
    capabilityNote:
      'RAW_OBSERVABLES (simulated): Canopy Moisture Precision specialist — highest signal-to-noise under dense vegetation.',
  },
  canyon_pickup: {
    archetype: 'canyon_pickup',
    name: 'Canyon Pickup',
    code: 'C',
    tagline: 'High-clearance truck specialized in steep-canyon satellite tracking',
    bodyColor: '#2E8B6E',
    accentColor: '#9CE3C8',
    capability: 'RAW_OBSERVABLES',
    specialty: 'canyon_satellites',
    specialtyLabel: 'Canyon Sat-Lock',
    specialtyBonusSummary: 'Tracks satellites down to 10° elevation & cuts canyon multipath loss by 65%',
    dataAffinities: { coverage: 74, moisture: 86, satellites: 99, uncertainty: 82 },
    coverageReachMultiplier: 1.0,
    freshnessHalfLifeMultiplier: 1.05,
    moistureSnrMultiplier: 1.2,
    canyonMultipathResistance: 0.35,
    minElevationMaskDeg: 10,
    uncertaintyGainMultiplier: 1.15,
    simulatedReceiverQuality: 0.95,
    simulatedNoiseDb: 1.35,
    simulatedAntennaConfig: 'Simulated elevated cab-bar multi-angle RHCP helical',
    simulatedAvailability: 0.96,
    volunteerAvailabilityLabel: 'Backcountry ranger volunteer',
    travelSpeedUnitsPerMin: 25,
    deploymentCost: 9,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: true,
    capabilityNote:
      'RAW_OBSERVABLES (simulated): Canyon Satellite Specialist — resists steep gorge occlusion and forest multipath.',
  },
  drift_ev: {
    archetype: 'drift_ev',
    name: 'Drift EV',
    code: 'D',
    tagline: 'Low-noise electric scout specialized in rapid uncertainty reduction',
    bodyColor: '#D9A434',
    accentColor: '#FDE7A8',
    capability: 'RAW_OBSERVABLES',
    specialty: 'uncertainty_efficiency',
    specialtyLabel: 'Uncertainty Scout',
    specialtyBonusSummary: '+38% uncertainty reduction (Δσ) per epoch at lowest budget cost (4 cr)',
    dataAffinities: { coverage: 82, moisture: 78, satellites: 76, uncertainty: 97 },
    coverageReachMultiplier: 1.06,
    freshnessHalfLifeMultiplier: 1.15,
    moistureSnrMultiplier: 1.18,
    canyonMultipathResistance: 0.85,
    minElevationMaskDeg: 14,
    uncertaintyGainMultiplier: 1.38,
    simulatedReceiverQuality: 0.89,
    simulatedNoiseDb: 1.65,
    simulatedAntennaConfig: 'Simulated low-noise shark-fin dual-band RHCP',
    simulatedAvailability: 0.92,
    volunteerAvailabilityLabel: 'High urban/foothill availability',
    travelSpeedUnitsPerMin: 35,
    deploymentCost: 4,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: false,
    capabilityNote:
      'RAW_OBSERVABLES (simulated): Uncertainty Scout specialist — maximizes σ reduction per credit on unobserved blind spots.',
  },
  evergreen_van: {
    archetype: 'evergreen_van',
    name: 'Evergreen Van',
    code: 'E',
    tagline: 'Delivery fleet van exposing GPS coordinates only (PVT_ONLY)',
    bodyColor: '#5B6E7D',
    accentColor: '#C5D4DE',
    capability: 'PVT_ONLY',
    specialty: 'route_logistics',
    specialtyLabel: 'Logistics Only (PVT)',
    specialtyBonusSummary: 'Route planning only — 0 scientific GNSS epochs (no raw C/N0)',
    dataAffinities: { coverage: 25, moisture: 0, satellites: 15, uncertainty: 0 },
    coverageReachMultiplier: 0,
    freshnessHalfLifeMultiplier: 1.0,
    moistureSnrMultiplier: 0,
    canyonMultipathResistance: 1.0,
    minElevationMaskDeg: 15,
    uncertaintyGainMultiplier: 0,
    simulatedReceiverQuality: 0.0,
    simulatedNoiseDb: 0,
    simulatedAntennaConfig: 'Standard navigation module (position/velocity/time only)',
    simulatedAvailability: 0.92,
    volunteerAvailabilityLabel: 'Always available (route planning only)',
    travelSpeedUnitsPerMin: 24,
    deploymentCost: 2,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: false,
    capabilityNote:
      'PVT_ONLY: can preview route logistics, but does NOT expose raw C/N0 observables and generates 0 scientific observations.',
  },
  foothill_compact: {
    archetype: 'foothill_compact',
    name: 'Foothill Compact',
    code: 'F',
    tagline: 'Legacy consumer car with locked OEM telematics (UNSUPPORTED)',
    bodyColor: '#8B5E6E',
    accentColor: '#E3C3CF',
    capability: 'UNSUPPORTED',
    specialty: 'locked_oem',
    specialtyLabel: 'Locked OEM (N/A)',
    specialtyBonusSummary: 'No documented raw GNSS access — blocked from scientific dispatch',
    dataAffinities: { coverage: 0, moisture: 0, satellites: 0, uncertainty: 0 },
    coverageReachMultiplier: 0,
    freshnessHalfLifeMultiplier: 1.0,
    moistureSnrMultiplier: 0,
    canyonMultipathResistance: 1.0,
    minElevationMaskDeg: 15,
    uncertaintyGainMultiplier: 0,
    simulatedReceiverQuality: 0.0,
    simulatedNoiseDb: 0,
    simulatedAntennaConfig: 'Closed OEM infotainment unit (no raw GNSS interface)',
    simulatedAvailability: 0.0,
    volunteerAvailabilityLabel: 'Not scientifically compatible',
    travelSpeedUnitsPerMin: 30,
    deploymentCost: 0,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: false,
    capabilityNote:
      'UNSUPPORTED: lacks verified OEM raw GNSS API access — cannot generate scientific observations until hardware compatibility is verified.',
  },
}

export function createInitialFleet(
  archetypes: VehicleArchetypeId[],
  depotNode: RoadNode,
  defaultDuration: ParkingDurationMin = 10,
  receiverQualityScale = 1,
): VehicleState[] {
  return archetypes.map((arch, idx) => {
    const baseSpec = VEHICLE_CATALOG[arch]
    const spec: VehicleSpec = {
      ...baseSpec,
      simulatedReceiverQuality:
        baseSpec.capability === 'RAW_OBSERVABLES'
          ? Number(Math.min(0.99, baseSpec.simulatedReceiverQuality * receiverQualityScale).toFixed(2))
          : 0,
    }
    const angle = (idx / Math.max(1, archetypes.length)) * Math.PI * 2
    const offsetR = 14
    return {
      id: `veh_${idx + 1}_${arch}`,
      spec,
      status: 'available',
      x: depotNode.x + Math.cos(angle) * offsetR,
      y: depotNode.y + Math.sin(angle) * offsetR,
      headingDeg: -90,
      currentNodeId: depotNode.id,
      targetNodeId: null,
      routeNodes: [],
      routeSegmentIndex: 0,
      routeProgress: 0,
      selectedDuration: defaultDuration,
      travelRemainingMin: 0,
      samplingElapsedMin: 0,
      activeSession: null,
      history: [],
      totalValidEpochs: 0,
      totalAttemptedEpochs: 0,
      totalNewAreaKm2: 0,
      deploymentsCount: 0,
      lastStatusNote: spec.capabilityNote,
    }
  })
}

/** Dijkstra shortest path across any generated regional road graph. */
export function findRoadPath(
  fromId: string,
  toId: string,
  nodes: RoadNode[],
  edges: RoadEdge[],
  canAccessRough: boolean,
): { path: string[]; totalDistance: number } | null {
  if (fromId === toId) return { path: [fromId], totalDistance: 0 }
  const nodeMap = new Map(nodes.map((n) => [n.id, n]))
  const adj = new Map<string, Array<{ to: string; dist: number }>>()

  for (const n of nodes) adj.set(n.id, [])
  for (const e of edges) {
    const na = nodeMap.get(e.from)
    const nb = nodeMap.get(e.to)
    if (!na || !nb) continue
    if (na.closed || nb.closed) continue
    if (!canAccessRough && (e.roadClass === 'trail_road' || (nb.roughAccess && e.to !== fromId))) {
      continue
    }
    const speedFactor =
      e.roadClass === 'highway' ? 0.8 : e.roadClass === 'arterial' ? 1.0 : e.roadClass === 'canyon' ? 1.2 : 1.45
    const w = e.distanceUnits * speedFactor
    adj.get(e.from)!.push({ to: e.to, dist: w })
    adj.get(e.to)!.push({ to: e.from, dist: w })
  }

  const dist = new Map<string, number>()
  const prev = new Map<string, string>()
  const unvisited = new Set<string>(nodes.map((n) => n.id))
  dist.set(fromId, 0)

  while (unvisited.size > 0) {
    let current: string | null = null
    let best = Infinity
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity
      if (d < best) {
        best = d
        current = id
      }
    }
    if (!current || best === Infinity) break
    unvisited.delete(current)
    if (current === toId) break

    for (const edge of adj.get(current) ?? []) {
      if (!unvisited.has(edge.to)) continue
      const alt = best + edge.dist
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt)
        prev.set(edge.to, current)
      }
    }
  }

  if (!prev.has(toId)) return null
  const path: string[] = []
  let cur: string | undefined = toId
  while (cur) {
    path.unshift(cur)
    cur = prev.get(cur)
  }
  return { path, totalDistance: dist.get(toId) ?? 0 }
}

export interface DropTacticalContext {
  constellation?: ConstellationWindow
  vehicles?: VehicleState[]
  sessionsHistory?: ObservationSession[]
  nodes?: RoadNode[]
  activeUpgrades?: TechUpgradeId[]
}

/** Validates whether dropping a vehicle at world coordinates (x, y) snaps to a valid parking location. */
export function validateVehicleDrop(
  x: number,
  y: number,
  vehicle: VehicleState,
  durationMin: ParkingDurationMin,
  budgetRemaining: number,
  nodes: RoadNode[],
  cells: EnvironmentCell[],
  priorNodeVisits: Map<string, number>,
  region: GeneratedRegionMetadata,
  tacticalCtx?: DropTacticalContext,
): DropValidation {
  const landCover = sampleRegionLandCover(region, x, y)
  const costCredits = durationCost(vehicle.spec.deploymentCost, durationMin, tacticalCtx?.activeUpgrades)
  const attempted = expectedEpochsForDuration(durationMin)

  let nearestNode: RoadNode | null = null
  let nearestDist = Infinity
  for (const node of nodes) {
    if (node.kind === 'depot') continue
    const d = Math.hypot(node.x - x, node.y - y)
    if (d < nearestDist) {
      nearestDist = d
      nearestNode = node
    }
  }

  if (nearestNode && nearestDist <= 56) {
    if (nearestNode.closed) {
      return {
        valid: false,
        nodeId: nearestNode.id,
        reason: nearestNode.closedReason || 'Road closed — parking prohibited.',
        landCover,
        estimatedNewAreaKm2: 0,
        estimatedNewCells: 0,
        estimatedValidEpochs: 0,
        estimatedAttemptedEpochs: attempted,
        costCredits,
        diminishingReturnPct: 0,
      }
    }

    if (nearestNode.roughAccess && !vehicle.spec.canAccessRoughTrailhead) {
      return {
        valid: false,
        nodeId: nearestNode.id,
        reason: `${nearestNode.name} requires a 4×4 vehicle (Boreal SUV or Canyon Pickup).`,
        landCover,
        estimatedNewAreaKm2: 0,
        estimatedNewCells: 0,
        estimatedValidEpochs: 0,
        estimatedAttemptedEpochs: attempted,
        costCredits,
        diminishingReturnPct: 0,
      }
    }

    if (vehicle.spec.capability === 'UNSUPPORTED') {
      return {
        valid: false,
        nodeId: nearestNode.id,
        reason: `${vehicle.spec.name} is UNSUPPORTED — lacks verified raw GNSS hardware access.`,
        landCover,
        estimatedNewAreaKm2: 0,
        estimatedNewCells: 0,
        estimatedValidEpochs: 0,
        estimatedAttemptedEpochs: attempted,
        costCredits: 0,
        diminishingReturnPct: 0,
      }
    }

    if (costCredits > budgetRemaining) {
      return {
        valid: false,
        nodeId: nearestNode.id,
        reason: `Insufficient budget (${costCredits} cr needed, ${budgetRemaining} cr left).`,
        landCover,
        estimatedNewAreaKm2: 0,
        estimatedNewCells: 0,
        estimatedValidEpochs: 0,
        estimatedAttemptedEpochs: attempted,
        costCredits,
        diminishingReturnPct: 0,
      }
    }

    const priorVisits = priorNodeVisits.get(nearestNode.id) ?? 0
    const benefit = estimateDeploymentBenefit(
      nearestNode,
      durationMin,
      vehicle.spec,
      cells,
      priorVisits,
    )
    const sky = tacticalCtx?.constellation
    let skyFactor = 0.92
    let constellationNote: string | undefined
    if (sky && vehicle.spec.capability === 'RAW_OBSERVABLES') {
      if (sky.phase === 'zenith_cluster') {
        skyFactor = 0.98
        constellationNote = 'Zenith Cluster active: +16% SNR & high-angle canyon sky lock'
      } else if (sky.phase === 'canyon_occlusion' && nearestNode.horizonClearance < 0.8) {
        if (
          vehicle.spec.specialty === 'canyon_satellites' ||
          tacticalCtx?.activeUpgrades?.includes('dual_band_firmware')
        ) {
          skyFactor = 0.93
          constellationNote = 'Low-angle mask resisted by low-elevation tracking specialty'
        } else {
          skyFactor = 0.74
          constellationNote = 'Canyon Mask warning: low-angle pass occludes 15°-mask receivers here'
        }
      }
    }

    let synergyPreview: string | undefined
    if (vehicle.spec.capability === 'RAW_OBSERVABLES' && tacticalCtx?.vehicles) {
      const nodeMap = new Map(nodes.map((n) => [n.id, n]))
      for (const other of tacticalCtx.vehicles) {
        if (other.id === vehicle.id || other.spec.capability !== 'RAW_OBSERVABLES') continue
        if (other.spec.specialty === vehicle.spec.specialty) continue
        const otherNodeId =
          other.status === 'sampling' || other.status === 'completed'
            ? other.currentNodeId
            : other.status === 'traveling'
              ? other.targetNodeId
              : null
        if (!otherNodeId || otherNodeId === nearestNode.id) continue
        const otherNode = nodeMap.get(otherNodeId)
        if (!otherNode) continue
        const dist = Math.hypot(otherNode.x - nearestNode.x, otherNode.y - nearestNode.y)
        if (dist > 25 && dist <= 220) {
          synergyPreview = `★ Cross-Calibration Synergy (+22% Δσ) with ${other.spec.name}`
          break
        }
      }
    }

    const estValid =
      vehicle.spec.capability === 'RAW_OBSERVABLES'
        ? Math.round(attempted * vehicle.spec.simulatedAvailability * skyFactor)
        : 0

    return {
      valid: true,
      nodeId: nearestNode.id,
      reason:
        vehicle.spec.capability === 'PVT_ONLY'
          ? `PVT_ONLY warning: ${vehicle.spec.name} supports logistics only (0 scientific GNSS epochs).`
          : `Park ${vehicle.spec.name} (${vehicle.spec.specialtyLabel}) at ${nearestNode.name} · ${durationMin}m (~${estValid}/${attempted} ep).`,
      landCover,
      estimatedNewAreaKm2: benefit.newAreaKm2,
      estimatedNewCells: benefit.newCells,
      estimatedValidEpochs: estValid,
      estimatedAttemptedEpochs: attempted,
      costCredits,
      diminishingReturnPct: benefit.diminishingReturnPct,
      constellationNote,
      synergyPreview,
    }
  }

  let reason = 'No designated road pullout or parking lot here. Drop onto a highlighted parking pin.'
  if (landCover === 'ocean') {
    reason = 'Invalid placement: Ocean water — vehicles cannot park in water.'
  } else if (landCover === 'water_reservoir') {
    reason = 'Invalid placement: Lake or river water — select a lakeside overlook or trailhead.'
  } else if (isPointInRegionBuilding(region, x, y)) {
    reason = 'Invalid placement: Private building block — use a designated parking lot or street pullout.'
  } else if (landCover === 'ridge_rock') {
    reason = 'Invalid placement: Roadless rocky peak — park at a ridge turnout instead.'
  } else if (landCover === 'dense_forest') {
    reason = 'Invalid placement: Roadless dense forest — park at the nearest canyon trailhead.'
  }

  return {
    valid: false,
    nodeId: null,
    reason,
    landCover,
    estimatedNewAreaKm2: 0,
    estimatedNewCells: 0,
    estimatedValidEpochs: 0,
    estimatedAttemptedEpochs: attempted,
    costCredits,
    diminishingReturnPct: 0,
  }
}

export function durationCost(
  baseCost: number,
  durationMin: ParkingDurationMin,
  activeUpgrades?: TechUpgradeId[],
): number {
  if (baseCost <= 0) return 0
  const mult = durationMin === 5 ? 0.75 : durationMin === 10 ? 1.0 : 1.45
  const raw = Math.max(1, Math.round(baseCost * mult))
  if (durationMin === 20 && activeUpgrades?.includes('extended_stipend')) {
    return Math.max(2, raw - 2)
  }
  return raw
}
