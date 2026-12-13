// Original fictional vehicle catalog, capability definitions, road routing,
// and placement validation for Firewatch: The Parking Network.
// All sensing characteristics are explicitly marked as simulation assumptions.

import type {
  DropValidation,
  EnvironmentCell,
  ParkingDurationMin,
  RoadEdge,
  RoadNode,
  VehicleArchetypeId,
  VehicleSpec,
  VehicleState,
} from '../models/types.ts'
import { isRestrictedBuildingZone, landCoverAt } from '../scenarios/santaBarbaraMap.ts'
import { estimateDeploymentBenefit } from './CoverageEngine.ts'
import { expectedEpochsForDuration } from './ObservationEngine.ts'

export const VEHICLE_CATALOG: Record<VehicleArchetypeId, VehicleSpec> = {
  aurora_sedan: {
    archetype: 'aurora_sedan',
    name: 'Aurora Sedan',
    code: 'A',
    tagline: 'Fast highway commuter with panoramic roof RHCP sensor assumption',
    bodyColor: '#3B82B6',
    accentColor: '#9ED4F5',
    capability: 'RAW_OBSERVABLES',
    simulatedReceiverQuality: 0.87,
    simulatedNoiseDb: 1.9,
    simulatedAntennaConfig: 'Simulated roof-glass RHCP patch (L1 C/A)',
    simulatedAvailability: 0.91,
    volunteerAvailabilityLabel: 'High commuter availability',
    travelSpeedUnitsPerMin: 34,
    deploymentCost: 5,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: false,
    capabilityNote: 'RAW_OBSERVABLES (simulated): contributes calibrated 15s C/N0 epochs on paved roads.',
  },
  boreal_suv: {
    archetype: 'boreal_suv',
    name: 'Boreal SUV',
    code: 'B',
    tagline: 'All-weather foothill volunteer with roof-rack helical mount assumption',
    bodyColor: '#E56B3C',
    accentColor: '#FFD1B8',
    capability: 'RAW_OBSERVABLES',
    simulatedReceiverQuality: 0.92,
    simulatedNoiseDb: 1.55,
    simulatedAntennaConfig: 'Simulated roof-rack 43×50 mm RHCP helical',
    simulatedAvailability: 0.94,
    volunteerAvailabilityLabel: 'Frequent trailhead visitor',
    travelSpeedUnitsPerMin: 28,
    deploymentCost: 7,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: true,
    capabilityNote: 'RAW_OBSERVABLES (simulated): accesses steep ridge trailheads with high signal stability.',
  },
  canyon_pickup: {
    archetype: 'canyon_pickup',
    name: 'Canyon Pickup',
    code: 'C',
    tagline: 'High-clearance backcountry truck with elevated cab antenna assumption',
    bodyColor: '#2E8B6E',
    accentColor: '#9CE3C8',
    capability: 'RAW_OBSERVABLES',
    simulatedReceiverQuality: 0.95,
    simulatedNoiseDb: 1.35,
    simulatedAntennaConfig: 'Simulated elevated cab-bar RHCP helical',
    simulatedAvailability: 0.95,
    volunteerAvailabilityLabel: 'Backcountry ranger volunteer',
    travelSpeedUnitsPerMin: 25,
    deploymentCost: 9,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: true,
    capabilityNote: 'RAW_OBSERVABLES (simulated): highest canopy clearance and ridge access, higher budget cost.',
  },
  drift_ev: {
    archetype: 'drift_ev',
    name: 'Drift EV',
    code: 'D',
    tagline: 'Low-cost neighborhood electric hatchback for rapid gap scouting',
    bodyColor: '#D9A434',
    accentColor: '#FDE7A8',
    capability: 'RAW_OBSERVABLES',
    simulatedReceiverQuality: 0.84,
    simulatedNoiseDb: 2.1,
    simulatedAntennaConfig: 'Simulated shark-fin dual-band RHCP',
    simulatedAvailability: 0.89,
    volunteerAvailabilityLabel: 'High urban/foothill availability',
    travelSpeedUnitsPerMin: 36,
    deploymentCost: 4,
    maxDurations: [5, 10, 20],
    canAccessRoughTrailhead: false,
    capabilityNote: 'RAW_OBSERVABLES (simulated): economical rapid scout for paved neighborhoods & overlooks.',
  },
  evergreen_van: {
    archetype: 'evergreen_van',
    name: 'Evergreen Van',
    code: 'E',
    tagline: 'Delivery fleet van exposing GPS coordinates only (PVT_ONLY)',
    bodyColor: '#5B6E7D',
    accentColor: '#C5D4DE',
    capability: 'PVT_ONLY',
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
      'PVT_ONLY: can preview route coverage logistics, but does NOT expose raw C/N0 observables and generates 0 scientific observations.',
  },
  foothill_compact: {
    archetype: 'foothill_compact',
    name: 'Foothill Compact',
    code: 'F',
    tagline: 'Legacy consumer car with locked OEM telematics (UNSUPPORTED)',
    bodyColor: '#8B5E6E',
    accentColor: '#E3C3CF',
    capability: 'UNSUPPORTED',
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
    // Slight deterministic parking offset around depot so multiple idle vehicles don't stack on 1 pixel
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

/** Dijkstra shortest path across the Santa Barbara road graph. */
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
    // Never route through closed roads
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
): DropValidation {
  const landCover = landCoverAt(x, y)
  const costCredits = durationCost(vehicle.spec.deploymentCost, durationMin)
  const attempted = expectedEpochsForDuration(durationMin)

  // Check if dropped near a road/parking node (within 56 world units snap radius)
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
        reason: `${nearestNode.name} requires a high-clearance vehicle (Boreal SUV or Canyon Pickup).`,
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
        reason: `Insufficient budget (${costCredits} cr needed, ${budgetRemaining} cr remaining). Choose a shorter duration or lower-cost car.`,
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
      vehicle.spec.capability,
      cells,
      priorVisits,
    )
    const estValid =
      vehicle.spec.capability === 'RAW_OBSERVABLES'
        ? Math.round(attempted * vehicle.spec.simulatedAvailability * 0.92)
        : 0

    return {
      valid: true,
      nodeId: nearestNode.id,
      reason:
        vehicle.spec.capability === 'PVT_ONLY'
          ? `PVT_ONLY warning: ${vehicle.spec.name} can park at ${nearestNode.name} for coverage logistics, but will collect 0 scientific GNSS epochs.`
          : `Ready to park ${vehicle.spec.name} at ${nearestNode.name} (${durationMin} min · ~${estValid}/${attempted} valid epochs).`,
      landCover,
      estimatedNewAreaKm2: benefit.newAreaKm2,
      estimatedNewCells: benefit.newCells,
      estimatedValidEpochs: estValid,
      estimatedAttemptedEpochs: attempted,
      costCredits,
      diminishingReturnPct: benefit.diminishingReturnPct,
    }
  }

  // Dropped outside any valid parking lot / trailhead -> give specific terrain rejection reason
  let reason = 'No designated road pullout or parking lot here. Drop onto a highlighted parking pin.'
  if (landCover === 'ocean') {
    reason = 'Invalid placement: Pacific Ocean — vehicles cannot park in water.'
  } else if (landCover === 'water_reservoir') {
    reason = 'Invalid placement: Reservoir water body — select a lakeside overlook instead.'
  } else if (isRestrictedBuildingZone(x, y)) {
    reason = 'Invalid placement: Private residential building block — use a public street lot or trailhead.'
  } else if (landCover === 'ridge_rock') {
    reason = 'Invalid placement: Steep rocky ridge without road access — park at a ridge turnout.'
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

export function durationCost(baseCost: number, durationMin: ParkingDurationMin): number {
  if (baseCost <= 0) return 0
  const mult = durationMin === 5 ? 0.75 : durationMin === 10 ? 1.0 : 1.45
  return Math.max(1, Math.round(baseCost * mult))
}
