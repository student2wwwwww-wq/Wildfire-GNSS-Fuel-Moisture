// Core SimulationEngine: pure, deterministic state transitions for Firewatch: The Parking Network.
// Decoupled from React so all gameplay mechanics can be unit-tested and run offline.

import type {
  ActivityFeedItem,
  DropValidation,
  FieldInspectionRecord,
  GameState,
  MetricsPoint,
  ParkingDurationMin,
  SandboxConfig,
  ScenarioConfig,
  ScenarioId,
  SimulationSpeed,
  TechUpgradeId,
  UndoSnapshot,
  VehicleArchetypeId,
  VehicleState,
} from '../models/types.ts'
import { GRID_COLS, GRID_ROWS } from '../scenarios/santaBarbaraMap.ts'
import { DEFAULT_SANDBOX_CONFIG, SCENARIOS, buildCustomUsScenario } from '../scenarios/presets.ts'
import {
  buildSessionImpact,
  evaluateFleetSynergyLinks,
  getActiveMobileRelayPoints,
  recomputeSpatialFields,
} from './CoverageEngine.ts'
import {
  advanceDiurnalFuelDrying,
  applyDynamicEvent,
  updateSatelliteVisibilityField,
} from './EnvironmentEngine.ts'
import { generateRegionWorld } from './RegionGenerator.ts'
import {
  EPOCHS_PER_MINUTE,
  advanceSessionEpochs,
  createObservationSession,
  evaluateConstellationWindow,
  expectedEpochsForDuration,
} from './ObservationEngine.ts'
import {
  computeScoreBreakdown,
  evaluateAchievements,
  evaluateTacticalDirectives,
  runBaselineComparison,
} from './ScoringEngine.ts'
import {
  createInitialFleet,
  durationCost,
  findRoadPath,
  validateVehicleDrop,
} from './VehicleEngine.ts'

let feedCounter = 0
function makeFeed(
  simMinute: number,
  tone: ActivityFeedItem['tone'],
  title: string,
  detail: string,
): ActivityFeedItem {
  feedCounter += 1
  return {
    id: `feed_${feedCounter}_${Math.round(simMinute * 10)}`,
    simMinute: Number(simMinute.toFixed(1)),
    tone,
    title,
    detail,
  }
}

function buildSandboxFleet(count: number): VehicleArchetypeId[] {
  const pool: VehicleArchetypeId[] = [
    'boreal_suv',
    'aurora_sedan',
    'canyon_pickup',
    'drift_ev',
    'evergreen_van',
    'foothill_compact',
  ]
  const clamped = Math.max(2, Math.min(12, count))
  const list: VehicleArchetypeId[] = []
  for (let i = 0; i < clamped; i++) {
    // Keep at least 70% RAW_OBSERVABLES when scaling up
    if (i < 6) list.push(pool[i])
    else list.push(pool[i % 4])
  }
  return list
}

function cloneStateShallowForMutation(state: GameState): GameState {
  return {
    ...state,
    cells: state.cells.map((c) => ({ ...c })),
    stations: state.stations.map((s) => ({ ...s })),
    vehicles: state.vehicles.map((v) => ({
      ...v,
      routeNodes: [...v.routeNodes],
      history: [...v.history],
      activeSession: v.activeSession
        ? {
            ...v.activeSession,
            rejectBreakdown: { ...v.activeSession.rejectBreakdown },
            samples: [...v.activeSession.samples],
          }
        : null,
    })),
    sessionsHistory: [...state.sessionsHistory],
    inspections: [...state.inspections],
    metricsHistory: [...state.metricsHistory],
    activeUpgrades: [...state.activeUpgrades],
    synergyLinks: [...state.synergyLinks],
    directives: state.directives.map((d) => ({ ...d })),
    dynamicEvents: state.dynamicEvents.map((e) => ({ ...e })),
    feed: [...state.feed],
    undoStack: [...state.undoStack],
  }
}

function createUndoSnapshot(state: GameState): UndoSnapshot {
  return {
    vehicles: state.vehicles.map((v) => ({
      ...v,
      routeNodes: [...v.routeNodes],
      history: [...v.history],
      activeSession: v.activeSession
        ? {
            ...v.activeSession,
            rejectBreakdown: { ...v.activeSession.rejectBreakdown },
            samples: [...v.activeSession.samples],
          }
        : null,
    })),
    budgetRemaining: state.budgetRemaining,
    simMinute: state.simMinute,
    roundNumber: 1,
    fieldTeamsRemaining: state.fieldTeamsRemaining,
    inspections: [...state.inspections],
    sessionsHistory: [...state.sessionsHistory],
    metricsHistory: [...state.metricsHistory],
    dynamicEventsTriggered: state.dynamicEvents.filter((e) => e.triggered).map((e) => e.id),
    stationsOnline: Object.fromEntries(state.stations.map((s) => [s.id, s.online])),
    cellsSnapshot: state.cells.map((c) => ({
      trueMoisturePct: c.trueMoisturePct,
      trueAnomalyScore: c.trueAnomalyScore,
      trueSignalShiftDb: c.trueSignalShiftDb,
      observed: c.observed,
      observedByVehicle: c.observedByVehicle,
      validEpochCount: c.validEpochCount,
      lastObservedSimMin: c.lastObservedSimMin,
      inspected: c.inspected,
      inspectionConfirmedAnomaly: c.inspectionConfirmedAnomaly,
    })),
  }
}

export function createGameStateFromScenario(
  baseScenario: ScenarioConfig,
  sandboxOverrides?: Partial<SandboxConfig>,
  existingAchievements: GameState['unlockedAchievements'] = [],
  activeUpgrades: TechUpgradeId[] = [],
): GameState {
  const sandboxConfig: SandboxConfig = {
    ...DEFAULT_SANDBOX_CONFIG,
    ...(baseScenario.sandbox ?? {}),
    ...(sandboxOverrides ?? {}),
  }

  const isSandbox = baseScenario.mode === 'sandbox'
  const effectiveSeed = isSandbox ? sandboxConfig.seed : baseScenario.seed
  const upgradeBudgetBonus = !isSandbox && activeUpgrades.includes('extended_stipend') ? 10 : 0
  const upgradeFieldTeamBonus = !isSandbox && activeUpgrades.includes('mobile_oven_kit') ? 1 : 0
  const satScale = isSandbox ? sandboxConfig.satelliteAvailabilityScale : 1.0

  const scenario: ScenarioConfig = isSandbox
    ? {
        ...baseScenario,
        seed: effectiveSeed,
        budgetCredits: sandboxConfig.budgetCredits,
        fieldTeamsTotal: sandboxConfig.fieldTeams,
        timeLimitMin: sandboxConfig.timeLimitMin,
        fleetArchetypes: buildSandboxFleet(sandboxConfig.vehicleCount),
        sandbox: sandboxConfig,
      }
    : {
        ...baseScenario,
        budgetCredits: baseScenario.budgetCredits + upgradeBudgetBonus,
        fieldTeamsTotal: baseScenario.fieldTeamsTotal + upgradeFieldTeamBonus,
      }

  const world = generateRegionWorld({
    name: scenario.regionName,
    stateCode: scenario.stateCode,
    landform: scenario.landform,
    centerLat: scenario.centerLat,
    centerLon: scenario.centerLon,
    seed: effectiveSeed,
    vegetationPattern: isSandbox ? sandboxConfig.vegetationPattern : 'chaparral_gradient',
    satScale,
    stationOutages: scenario.stationOutages,
  })
  const { region, cells, nodes, edges, stations, fireZones } = world

  const depot = nodes.find((n) => n.kind === 'depot') ?? nodes[0]
  const vehicles = createInitialFleet(
    scenario.fleetArchetypes,
    depot,
    isSandbox ? sandboxConfig.defaultDuration : 10,
    isSandbox ? sandboxConfig.receiverQualityScale : 1.0,
  )

  const initialMetrics = recomputeSpatialFields(
    cells,
    stations,
    [],
    vehicles,
    nodes,
    [],
    0,
    activeUpgrades,
  )
  const constellation = evaluateConstellationWindow(0, effectiveSeed, satScale)
  const score = computeScoreBreakdown(
    initialMetrics,
    initialMetrics,
    [],
    [],
    scenario.budgetCredits,
    scenario.budgetCredits,
    'active',
  )

  const firstWorkingVehicle =
    vehicles.find((v) => v.spec.capability === 'RAW_OBSERVABLES') ?? vehicles[0]

  const directives = evaluateTacticalDirectives({
    scenario,
    budgetTotal: scenario.budgetCredits,
    budgetRemaining: scenario.budgetCredits,
    metrics: initialMetrics,
    synergyLinks: [],
  })

  const state: GameState = {
    scenario,
    region,
    seed: effectiveSeed,
    simMinute: 0,
    timeLimitMin: scenario.timeLimitMin,
    speed: scenario.defaultSpeed,
    paused: false,
    phase: 'active',
    endReason: null,
    budgetTotal: scenario.budgetCredits,
    budgetRemaining: scenario.budgetCredits,
    fieldTeamsTotal: scenario.fieldTeamsTotal,
    fieldTeamsRemaining: scenario.fieldTeamsTotal,
    cells,
    gridCols: GRID_COLS,
    gridRows: GRID_ROWS,
    nodes,
    edges,
    stations,
    fireZones,
    vehicles,
    selectedVehicleId: firstWorkingVehicle?.id ?? null,
    selectedNodeId: null,
    inspectedCellIndex: null,
    sessionsHistory: [],
    inspections: [],
    dynamicEvents: scenario.dynamicEvents.map((e) => ({ ...e, triggered: false })),
    initialMetrics,
    metrics: initialMetrics,
    metricsHistory: [
      {
        simMinute: 0,
        coveragePct: initialMetrics.coveragePct,
        meanUncertainty: initialMetrics.meanUncertainty,
        validEpochs: 0,
      },
    ],
    activeUpgrades: [...activeUpgrades],
    constellation,
    synergyLinks: [],
    directives,
    score,
    unlockedAchievements: [...existingAchievements],
    baselineComparison: null,
    lastImpact: null,
    feed: [
      makeFeed(
        0,
        'info',
        `${scenario.title} · ${region.landformLabel}`,
        `Fixed stations cover ${initialMetrics.coveragePct.toFixed(1)}% of ${region.name}, ${region.stateCode}. ${scenario.recommendedSpecialtyTip ?? 'Deploy volunteer vehicles into blind spots.'}`,
      ),
    ],
    onboardingStep: 0,
    undoStack: [],
    sandboxConfig,
  }

  return state
}

export function createGameState(
  scenarioId: ScenarioId = 'level_1_santa_barbara',
  sandboxOverrides?: Partial<SandboxConfig>,
  existingAchievements: GameState['unlockedAchievements'] = [],
  activeUpgrades: TechUpgradeId[] = [],
): GameState {
  return createGameStateFromScenario(
    SCENARIOS[scenarioId],
    sandboxOverrides,
    existingAchievements,
    activeUpgrades,
  )
}

export function createCustomUsRegionState(
  lat: number,
  lon: number,
  existingAchievements: GameState['unlockedAchievements'] = [],
  customTitle?: string,
  activeUpgrades: TechUpgradeId[] = [],
): GameState {
  const customScenario = buildCustomUsScenario(lat, lon, customTitle)
  return createGameStateFromScenario(
    customScenario,
    undefined,
    existingAchievements,
    activeUpgrades,
  )
}

function priorVisitsMap(state: GameState): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of state.sessionsHistory) {
    if (s.validEpochs > 0) m.set(s.nodeId, (m.get(s.nodeId) ?? 0) + 1)
  }
  for (const v of state.vehicles) {
    if (v.activeSession && v.activeSession.validEpochs > 0) {
      m.set(v.activeSession.nodeId, (m.get(v.activeSession.nodeId) ?? 0) + 1)
    }
  }
  return m
}

export function previewDeployment(
  state: GameState,
  vehicleId: string,
  worldX: number,
  worldY: number,
  durationMin?: ParkingDurationMin,
): DropValidation {
  const vehicle = state.vehicles.find((v) => v.id === vehicleId)
  if (!vehicle) {
    return {
      valid: false,
      nodeId: null,
      reason: 'Select a vehicle from the fleet first.',
      landCover: 'chaparral',
      estimatedNewAreaKm2: 0,
      estimatedNewCells: 0,
      estimatedValidEpochs: 0,
      estimatedAttemptedEpochs: 0,
      costCredits: 0,
      diminishingReturnPct: 0,
    }
  }
  const dur = durationMin ?? vehicle.selectedDuration
  return validateVehicleDrop(
    worldX,
    worldY,
    vehicle,
    dur,
    state.budgetRemaining,
    state.nodes,
    state.cells,
    priorVisitsMap(state),
    state.region,
    {
      constellation: state.constellation,
      vehicles: state.vehicles,
      sessionsHistory: state.sessionsHistory,
      nodes: state.nodes,
      activeUpgrades: state.activeUpgrades,
    },
  )
}

export function deployVehicle(
  prevState: GameState,
  vehicleId: string,
  nodeId: string,
  durationOverride?: ParkingDurationMin,
): { state: GameState; ok: boolean; message: string } {
  if (prevState.phase !== 'active') {
    return { state: prevState, ok: false, message: 'Mission has ended. Restart or start a new scenario.' }
  }
  const targetNode = prevState.nodes.find((n) => n.id === nodeId)
  const existingVeh = prevState.vehicles.find((v) => v.id === vehicleId)
  if (!existingVeh || !targetNode) {
    return { state: prevState, ok: false, message: 'Vehicle or target location not found.' }
  }

  const durationMin = durationOverride ?? existingVeh.selectedDuration
  const validation = validateVehicleDrop(
    targetNode.x,
    targetNode.y,
    existingVeh,
    durationMin,
    prevState.budgetRemaining,
    prevState.nodes,
    prevState.cells,
    priorVisitsMap(prevState),
    prevState.region,
    {
      constellation: prevState.constellation,
      vehicles: prevState.vehicles,
      sessionsHistory: prevState.sessionsHistory,
      nodes: prevState.nodes,
      activeUpgrades: prevState.activeUpgrades,
    },
  )

  if (!validation.valid) {
    const next = cloneStateShallowForMutation(prevState)
    next.feed.unshift(makeFeed(next.simMinute, 'warning', 'Placement blocked', validation.reason))
    next.feed = next.feed.slice(0, 24)
    return { state: next, ok: false, message: validation.reason }
  }

  const route = findRoadPath(
    existingVeh.currentNodeId,
    targetNode.id,
    prevState.nodes,
    prevState.edges,
    existingVeh.spec.canAccessRoughTrailhead,
  )
  if (!route) {
    const msg = `No accessible road route to ${targetNode.name} for ${existingVeh.spec.name}.`
    const next = cloneStateShallowForMutation(prevState)
    next.feed.unshift(makeFeed(next.simMinute, 'warning', 'Route unavailable', msg))
    return { state: next, ok: false, message: msg }
  }

  const state = cloneStateShallowForMutation(prevState)
  state.undoStack.push(createUndoSnapshot(prevState))
  if (state.undoStack.length > 15) state.undoStack.shift()

  const vehicle = state.vehicles.find((v) => v.id === vehicleId)!

  // If vehicle was already mid-session somewhere else, archive partial epochs cleanly
  if (vehicle.activeSession && vehicle.activeSession.attemptedEpochs > 0) {
    vehicle.activeSession.completedAtSimMin = state.simMinute
    state.sessionsHistory.push(vehicle.activeSession)
    vehicle.history.push(vehicle.activeSession)
    vehicle.activeSession = null
  }

  const cost = durationCost(vehicle.spec.deploymentCost, durationMin, state.activeUpgrades)
  state.budgetRemaining = Math.max(0, state.budgetRemaining - cost)
  vehicle.selectedDuration = durationMin
  vehicle.targetNodeId = targetNode.id
  vehicle.routeNodes = route.path
  vehicle.routeSegmentIndex = 0
  vehicle.routeProgress = 0
  vehicle.samplingElapsedMin = 0
  vehicle.deploymentsCount += 1

  const travelMin = route.totalDistance / vehicle.spec.travelSpeedUnitsPerMin
  vehicle.travelRemainingMin = Number(travelMin.toFixed(2))

  if (route.path.length <= 1 || travelMin < 0.05) {
    // Already parked at destination -> begin sampling immediately
    startVehicleSampling(state, vehicle, targetNode)
  } else {
    vehicle.status = 'traveling'
    vehicle.lastStatusNote = `En route to ${targetNode.name} (${Math.max(1, Math.round(travelMin))} sim min)`
  }

  state.selectedVehicleId = vehicle.id
  state.selectedNodeId = targetNode.id
  if (state.onboardingStep < 2) state.onboardingStep = 2
  if (state.paused) state.paused = false

  const note =
    vehicle.spec.capability === 'PVT_ONLY'
      ? `${vehicle.spec.name} dispatched to ${targetNode.name} (PVT_ONLY — route planning only, 0 GNSS epochs).`
      : `${vehicle.spec.name} dispatched to ${targetNode.name} for ${durationMin} min (${expectedEpochsForDuration(durationMin)} attempted epochs, -${cost} cr).`
  state.feed.unshift(
    makeFeed(
      state.simMinute,
      vehicle.spec.capability === 'PVT_ONLY' ? 'warning' : 'info',
      `Dispatched ${vehicle.spec.name}`,
      note,
    ),
  )
  state.feed = state.feed.slice(0, 24)

  // Auto-select next idle RAW_OBSERVABLES car so rapid multi-car placement feels effortless
  const nextIdle = state.vehicles.find(
    (v) => v.id !== vehicle.id && v.status === 'available' && v.spec.capability === 'RAW_OBSERVABLES',
  )
  if (nextIdle) {
    state.selectedVehicleId = nextIdle.id
  }

  return { state, ok: true, message: note }
}

function startVehicleSampling(state: GameState, vehicle: VehicleState, node: GameState['nodes'][number]) {
  // Small deterministic offset if another vehicle is already parked at the same node
  const othersHere = state.vehicles.filter(
    (v) => v.id !== vehicle.id && v.currentNodeId === node.id && (v.status === 'sampling' || v.status === 'completed' || v.status === 'parked'),
  ).length
  const offsetAngle = othersHere * 1.35
  const offsetR = othersHere > 0 ? 15 : 0
  vehicle.x = node.x + Math.cos(offsetAngle) * offsetR
  vehicle.y = node.y + Math.sin(offsetAngle) * offsetR
  vehicle.currentNodeId = node.id
  vehicle.status = 'sampling'
  vehicle.travelRemainingMin = 0
  vehicle.samplingElapsedMin = 0

  const cell = state.cells[node.cellRow * state.gridCols + node.cellCol]
  const isSandbox = state.scenario.mode === 'sandbox'
  const relayPoints = getActiveMobileRelayPoints(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  const session = createObservationSession({
    seed: state.seed + state.sessionsHistory.length * 7919 + vehicle.deploymentsCount * 353,
    sessionId: `sess_${state.sessionsHistory.length + 1}_${vehicle.id}_${Math.round(state.simMinute)}`,
    vehicleId: vehicle.id,
    spec: vehicle.spec,
    node,
    cell,
    stations: state.stations,
    durationMin: vehicle.selectedDuration,
    startedAtSimMin: state.simMinute,
    receiverQualityScale: isSandbox ? state.sandboxConfig.receiverQualityScale : 1,
    noiseScale: isSandbox ? state.sandboxConfig.noiseScale : 1,
    satScale: isSandbox ? state.sandboxConfig.satelliteAvailabilityScale : 1,
    constellationSeed: state.seed,
    activeUpgrades: state.activeUpgrades,
    relayPoints,
  })
  vehicle.activeSession = session
  vehicle.lastStatusNote =
    vehicle.spec.capability === 'PVT_ONLY'
      ? `Parked at ${node.name} (PVT_ONLY: no raw C/N0 observables)`
      : `Sampling GNSS L1 C/A at ${node.name} (0/${expectedEpochsForDuration(vehicle.selectedDuration)} epochs)`
}

export function recallVehicle(prevState: GameState, vehicleId: string): GameState {
  const existing = prevState.vehicles.find((v) => v.id === vehicleId)
  if (!existing || existing.status === 'available') return prevState

  const state = cloneStateShallowForMutation(prevState)
  state.undoStack.push(createUndoSnapshot(prevState))
  const vehicle = state.vehicles.find((v) => v.id === vehicleId)!
  const depot = state.nodes.find((n) => n.kind === 'depot') ?? state.nodes[0]

  // Keep any valid epochs already gathered before recalling
  if (vehicle.activeSession && vehicle.activeSession.attemptedEpochs > 0) {
    vehicle.activeSession.completedAtSimMin = state.simMinute
    state.sessionsHistory.push(vehicle.activeSession)
    vehicle.history.push(vehicle.activeSession)
  }

  vehicle.activeSession = null
  vehicle.status = 'available'
  vehicle.currentNodeId = depot.id
  vehicle.targetNodeId = null
  vehicle.routeNodes = []
  vehicle.routeSegmentIndex = 0
  vehicle.routeProgress = 0
  vehicle.travelRemainingMin = 0
  vehicle.samplingElapsedMin = 0
  const idx = state.vehicles.findIndex((v) => v.id === vehicleId)
  const angle = (idx / Math.max(1, state.vehicles.length)) * Math.PI * 2
  vehicle.x = depot.x + Math.cos(angle) * 14
  vehicle.y = depot.y + Math.sin(angle) * 14
  vehicle.headingDeg = -90
  vehicle.lastStatusNote = `Returned to ${state.region.stateCode} Fleet Hub — ready for redeployment.`

  state.metrics = recomputeSpatialFields(
    state.cells,
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.inspections,
    state.simMinute,
    state.activeUpgrades,
  )
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  state.directives = evaluateTacticalDirectives(state)
  const prevSynergyCount = state.synergyLinks.length
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  if (state.synergyLinks.length > prevSynergyCount) {
    const newest = state.synergyLinks[state.synergyLinks.length - 1]
    if (newest) {
      state.feed.unshift(
        makeFeed(state.simMinute, 'success', 'Fleet Synergy Linked', newest.label),
      )
    }
  }
  state.directives = evaluateTacticalDirectives(state)

  state.score = computeScoreBreakdown(
    state.metrics,
    state.initialMetrics,
    state.sessionsHistory,
    state.inspections,
    state.budgetTotal,
    state.budgetRemaining,
    state.phase,
  )
  state.feed.unshift(
    makeFeed(state.simMinute, 'info', `Recalled ${vehicle.spec.name}`, 'Returned to staging hub for redeployment.'),
  )
  state.feed = state.feed.slice(0, 24)
  return state
}

export function clearFleet(prevState: GameState): GameState {
  let state = prevState
  for (const v of prevState.vehicles) {
    if (v.status !== 'available') {
      state = recallVehicle(state, v.id)
    }
  }
  return state
}

export function undoLastAction(prevState: GameState): GameState {
  if (prevState.undoStack.length === 0) return prevState
  const state = cloneStateShallowForMutation(prevState)
  const snap = state.undoStack.pop()!
  state.vehicles = snap.vehicles
  state.budgetRemaining = snap.budgetRemaining
  state.simMinute = snap.simMinute
  state.fieldTeamsRemaining = snap.fieldTeamsRemaining
  state.inspections = snap.inspections
  state.sessionsHistory = snap.sessionsHistory
  state.metricsHistory = snap.metricsHistory
  const trigSet = new Set(snap.dynamicEventsTriggered)
  for (const ev of state.dynamicEvents) {
    ev.triggered = trigSet.has(ev.id)
  }
  for (const st of state.stations) {
    if (st.id in snap.stationsOnline) {
      st.online = snap.stationsOnline[st.id]
      if (st.online && st.statusLabel.includes('Offline')) {
        st.statusLabel = 'Online · Fixed Reference'
      }
    }
  }
  for (let i = 0; i < state.cells.length; i++) {
    const c = state.cells[i]
    const sc = snap.cellsSnapshot[i]
    if (sc) {
      c.trueMoisturePct = sc.trueMoisturePct
      c.trueAnomalyScore = sc.trueAnomalyScore
      c.trueSignalShiftDb = sc.trueSignalShiftDb
      c.observed = sc.observed
      c.observedByVehicle = sc.observedByVehicle
      c.validEpochCount = sc.validEpochCount
      c.lastObservedSimMin = sc.lastObservedSimMin
      c.inspected = sc.inspected
      c.inspectionConfirmedAnomaly = sc.inspectionConfirmedAnomaly
    }
  }
  const isSandbox = state.scenario.mode === 'sandbox'
  const satScale = isSandbox ? state.sandboxConfig.satelliteAvailabilityScale : 1
  state.constellation = evaluateConstellationWindow(state.simMinute, state.seed, satScale)
  state.metrics = recomputeSpatialFields(
    state.cells,
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.inspections,
    state.simMinute,
    state.activeUpgrades,
  )
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  state.directives = evaluateTacticalDirectives(state)
  const prevSynergyCount = state.synergyLinks.length
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  if (state.synergyLinks.length > prevSynergyCount) {
    const newest = state.synergyLinks[state.synergyLinks.length - 1]
    if (newest) {
      state.feed.unshift(
        makeFeed(state.simMinute, 'success', 'Fleet Synergy Linked', newest.label),
      )
    }
  }
  state.directives = evaluateTacticalDirectives(state)

  state.score = computeScoreBreakdown(
    state.metrics,
    state.initialMetrics,
    state.sessionsHistory,
    state.inspections,
    state.budgetTotal,
    state.budgetRemaining,
    state.phase,
  )
  state.feed.unshift(makeFeed(state.simMinute, 'info', 'Undid last action', 'Restored prior fleet and field-team state.'))
  state.feed = state.feed.slice(0, 24)
  return state
}

export function dispatchFieldTeam(
  prevState: GameState,
  cellIndex: number,
): { state: GameState; ok: boolean; record?: FieldInspectionRecord; message: string } {
  if (prevState.phase !== 'active') {
    return { state: prevState, ok: false, message: 'Mission already ended.' }
  }
  if (prevState.fieldTeamsRemaining <= 0) {
    return { state: prevState, ok: false, message: 'No virtual field sampling teams remaining.' }
  }
  const targetCell = prevState.cells[cellIndex]
  if (!targetCell || !targetCell.monitorable) {
    return { state: prevState, ok: false, message: 'Select a monitorable vegetated terrain cell for field verification.' }
  }
  if (targetCell.inspected) {
    return { state: prevState, ok: false, message: 'A field team has already sampled this cell.' }
  }

  const state = cloneStateShallowForMutation(prevState)
  state.undoStack.push(createUndoSnapshot(prevState))

  const cell = state.cells[cellIndex]
  const estBefore = cell.estimatedMoisturePct
  const uncBefore = cell.uncertainty
  const confirmedDryAnomaly = cell.trueAnomalyScore >= 0.48

  // Find nearest named landmark for clear reporting
  let nearestName = `Sector (${cell.col + 1},${cell.row + 1})`
  let bestD = Infinity
  for (const n of state.nodes) {
    const d = Math.hypot(n.x - cell.x, n.y - cell.y)
    if (d < bestD) {
      bestD = d
      nearestName = d < 75 ? `Near ${n.name}` : `${n.name} Sector`
    }
  }

  cell.inspected = true
  cell.inspectionConfirmedAnomaly = confirmedDryAnomaly
  state.fieldTeamsRemaining -= 1

  const teamIndex = state.fieldTeamsTotal - state.fieldTeamsRemaining
  const infoGain = Number(Math.max(0.08, uncBefore * (confirmedDryAnomaly ? 1.25 : 0.7)).toFixed(2))
  const summary = confirmedDryAnomaly
    ? `Confirmed dry vegetation anomaly (${cell.trueMoisturePct.toFixed(1)}% synthetic ground truth vs ${estBefore !== null ? estBefore.toFixed(1) + '% estimated' : 'unobserved'}).`
    : `Normal foliage moisture verified (${cell.trueMoisturePct.toFixed(1)}% synthetic ground truth). Use GNSS vehicle observations to target low-moisture clusters.`

  const record: FieldInspectionRecord = {
    id: `insp_${teamIndex}_${cellIndex}`,
    teamIndex,
    cellIndex,
    nodeName: nearestName,
    x: cell.x,
    y: cell.y,
    dispatchedAtSimMin: Number(state.simMinute.toFixed(1)),
    estimatedMoistureBefore: estBefore,
    uncertaintyBefore: uncBefore,
    trueMoisturePct: cell.trueMoisturePct,
    confirmedDryAnomaly,
    informationGain: infoGain,
    summary,
  }

  state.inspections.push(record)
  state.inspectedCellIndex = cellIndex
  if (state.onboardingStep < 5) state.onboardingStep = 5

  state.metrics = recomputeSpatialFields(
    state.cells,
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.inspections,
    state.simMinute,
    state.activeUpgrades,
  )
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  state.directives = evaluateTacticalDirectives(state)
  const prevSynergyCount = state.synergyLinks.length
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  if (state.synergyLinks.length > prevSynergyCount) {
    const newest = state.synergyLinks[state.synergyLinks.length - 1]
    if (newest) {
      state.feed.unshift(
        makeFeed(state.simMinute, 'success', 'Fleet Synergy Linked', newest.label),
      )
    }
  }
  state.directives = evaluateTacticalDirectives(state)

  state.score = computeScoreBreakdown(
    state.metrics,
    state.initialMetrics,
    state.sessionsHistory,
    state.inspections,
    state.budgetTotal,
    state.budgetRemaining,
    state.phase,
  )
  state.unlockedAchievements = evaluateAchievements(state, state.unlockedAchievements)
  recordMetricsPoint(state, true)

  state.feed.unshift(
    makeFeed(
      state.simMinute,
      confirmedDryAnomaly ? 'success' : 'warning',
      `Field Team #${teamIndex} · ${nearestName}`,
      summary,
    ),
  )
  state.feed = state.feed.slice(0, 24)

  checkMissionCompletion(state)
  return { state, ok: true, record, message: summary }
}

/** Advances the simulation clock, vehicle movement, GNSS epoch sampling, and dynamic events. */
export function tickSimulation(prevState: GameState, dtRealSeconds: number): GameState {
  if (prevState.paused || prevState.speed === 0 || prevState.phase !== 'active') {
    return prevState
  }

  // Convert real frame dt into simulated minutes
  // At 1x: 1 sim min per 60 real sec; at 60x: 1 sim min per 1 real sec; at 180x (Demo): 3 sim min per 1 real sec
  const dtSimMin = Math.min(3.5, (dtRealSeconds * prevState.speed) / 60)
  if (dtSimMin <= 0) return prevState

  const state = cloneStateShallowForMutation(prevState)
  const nodesById = new Map(state.nodes.map((n) => [n.id, n]))
  state.simMinute = Number(Math.min(state.timeLimitMin, state.simMinute + dtSimMin).toFixed(3))

  const isSandbox = state.scenario.mode === 'sandbox'
  const satScale = isSandbox ? state.sandboxConfig.satelliteAvailabilityScale : 1
  advanceDiurnalFuelDrying(state.cells, prevState.simMinute, state.simMinute)
  updateSatelliteVisibilityField(state.cells, state.simMinute, satScale)

  const prevSkyPhase = prevState.constellation.phase
  state.constellation = evaluateConstellationWindow(state.simMinute, state.seed, satScale)
  if (state.constellation.phase !== prevSkyPhase) {
    state.feed.unshift(
      makeFeed(
        state.simMinute,
        state.constellation.phase === 'zenith_cluster'
          ? 'success'
          : state.constellation.phase === 'canyon_occlusion'
            ? 'warning'
            : 'info',
        `Sky Window · ${state.constellation.label}`,
        `PDOP ${state.constellation.pdop.toFixed(2)} — ${state.constellation.tacticalNote}`,
      ),
    )
  }

  const activeRelayPoints = getActiveMobileRelayPoints(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )

  let fieldsDirty = false
  let forceMetricsPoint = false

  // 1. Trigger scheduled dynamic environmental events
  for (const ev of state.dynamicEvents) {
    if (!ev.triggered && state.simMinute >= ev.triggerAtSimMin) {
      ev.triggered = true
      applyDynamicEvent(ev, state.cells, state.stations)
      fieldsDirty = true
      forceMetricsPoint = true
      state.feed.unshift(makeFeed(state.simMinute, 'alert', ev.title, ev.description))
    }
  }

  // 2. Advance vehicles along roads and through 15-second GNSS epoch sessions
  for (const vehicle of state.vehicles) {
    if (vehicle.status === 'traveling' && vehicle.routeNodes.length >= 2) {
      let remainingMove = vehicle.spec.travelSpeedUnitsPerMin * dtSimMin
      while (remainingMove > 0 && vehicle.routeSegmentIndex < vehicle.routeNodes.length - 1) {
        const fromNode = nodesById.get(vehicle.routeNodes[vehicle.routeSegmentIndex])!
        const toNode = nodesById.get(vehicle.routeNodes[vehicle.routeSegmentIndex + 1])!
        const segLen = Math.max(1, Math.hypot(toNode.x - fromNode.x, toNode.y - fromNode.y))
        const distLeftOnSeg = (1 - vehicle.routeProgress) * segLen

        vehicle.headingDeg = (Math.atan2(toNode.y - fromNode.y, toNode.x - fromNode.x) * 180) / Math.PI

        if (remainingMove >= distLeftOnSeg) {
          remainingMove -= distLeftOnSeg
          vehicle.routeSegmentIndex += 1
          vehicle.routeProgress = 0
          vehicle.x = toNode.x
          vehicle.y = toNode.y
          vehicle.currentNodeId = toNode.id
        } else {
          vehicle.routeProgress += remainingMove / segLen
          vehicle.x = fromNode.x + (toNode.x - fromNode.x) * vehicle.routeProgress
          vehicle.y = fromNode.y + (toNode.y - fromNode.y) * vehicle.routeProgress
          remainingMove = 0
        }
      }

      // Compute remaining ETA
      let remDist = 0
      for (let i = vehicle.routeSegmentIndex; i < vehicle.routeNodes.length - 1; i++) {
        const a = nodesById.get(vehicle.routeNodes[i])!
        const b = nodesById.get(vehicle.routeNodes[i + 1])!
        const seg = Math.hypot(b.x - a.x, b.y - a.y)
        remDist += i === vehicle.routeSegmentIndex ? seg * (1 - vehicle.routeProgress) : seg
      }
      vehicle.travelRemainingMin = Number((remDist / vehicle.spec.travelSpeedUnitsPerMin).toFixed(2))

      if (vehicle.routeSegmentIndex >= vehicle.routeNodes.length - 1 && vehicle.targetNodeId) {
        const dest = nodesById.get(vehicle.targetNodeId)!
        startVehicleSampling(state, vehicle, dest)
        fieldsDirty = true
      }
    } else if (vehicle.status === 'sampling' && vehicle.activeSession) {
      vehicle.samplingElapsedMin = Number((vehicle.samplingElapsedMin + dtSimMin).toFixed(3))
      const node = nodesById.get(vehicle.activeSession.nodeId)!
      const cell = state.cells[node.cellRow * state.gridCols + node.cellCol]
      const targetEpochs = Math.min(
        expectedEpochsForDuration(vehicle.activeSession.durationMin),
        Math.floor(vehicle.samplingElapsedMin * EPOCHS_PER_MINUTE),
      )

      if (targetEpochs > vehicle.activeSession.attemptedEpochs) {
        const beforeMetrics = { ...state.metrics }
        const priorVisits = state.sessionsHistory.filter(
          (s) => s.nodeId === node.id && s.validEpochs > 0,
        ).length

        const prevAttempted = vehicle.activeSession.attemptedEpochs
        const newlyValid = advanceSessionEpochs(
          vehicle.activeSession,
          {
            seed: state.seed + state.sessionsHistory.length * 7919 + vehicle.deploymentsCount * 353,
            sessionId: vehicle.activeSession.id,
            vehicleId: vehicle.id,
            spec: vehicle.spec,
            node,
            cell,
            stations: state.stations,
            durationMin: vehicle.activeSession.durationMin,
            startedAtSimMin: vehicle.activeSession.startedAtSimMin,
            receiverQualityScale: isSandbox ? state.sandboxConfig.receiverQualityScale : 1,
            noiseScale: isSandbox ? state.sandboxConfig.noiseScale : 1,
            satScale,
            constellationSeed: state.seed,
            activeUpgrades: state.activeUpgrades,
            relayPoints: activeRelayPoints,
          },
          targetEpochs,
          state.simMinute,
        )

        vehicle.totalAttemptedEpochs += vehicle.activeSession.attemptedEpochs - prevAttempted
        if (newlyValid > 0) {
          vehicle.totalValidEpochs += newlyValid
          fieldsDirty = true
        }

        const totalGoal = expectedEpochsForDuration(vehicle.activeSession.durationMin)
        vehicle.lastStatusNote =
          vehicle.spec.capability === 'PVT_ONLY'
            ? `PVT_ONLY at ${node.name}: 0/${vehicle.activeSession.attemptedEpochs} valid (no raw C/N0)`
            : `Sampling ${node.name}: ${vehicle.activeSession.validEpochs}/${totalGoal} valid epochs`

        // Check if parking duration is complete
        if (vehicle.activeSession.attemptedEpochs >= totalGoal) {
          const completedSession = vehicle.activeSession
          completedSession.completedAtSimMin = state.simMinute
          vehicle.activeSession = null
          vehicle.status = 'completed'
          state.sessionsHistory.push(completedSession)

          const afterMetrics = recomputeSpatialFields(
            state.cells,
            state.stations,
            state.sessionsHistory,
            state.vehicles,
            state.nodes,
            state.inspections,
            state.simMinute,
          )
          const impact = buildSessionImpact(completedSession, beforeMetrics, afterMetrics, priorVisits)
          completedSession.impact = impact
          vehicle.history.push(completedSession)
          vehicle.totalNewAreaKm2 = Number((vehicle.totalNewAreaKm2 + impact.newAreaKm2).toFixed(1))
          vehicle.lastStatusNote = `Completed ${completedSession.durationMin}m at ${node.name} (${completedSession.validEpochs}/${completedSession.attemptedEpochs} valid) — click to redeploy.`

          state.metrics = afterMetrics
          state.lastImpact = impact
          fieldsDirty = false
          forceMetricsPoint = true

          if (state.onboardingStep < 3) state.onboardingStep = 3
          if (afterMetrics.priorityCellsCount > 0 && state.onboardingStep < 4) {
            state.onboardingStep = 4
          }

          state.feed.unshift(
            makeFeed(
              state.simMinute,
              completedSession.validEpochs > 0 ? 'success' : 'warning',
              `${vehicle.spec.name} finished at ${node.name}`,
              impact.summaryLines.slice(0, 2).join(' · '),
            ),
          )
        }
      }
    }
  }

  // Periodically refresh freshness decay & spatial fields
  if (fieldsDirty || Math.floor(state.simMinute) !== Math.floor(prevState.simMinute)) {
    state.metrics = recomputeSpatialFields(
      state.cells,
      state.stations,
      state.sessionsHistory,
      state.vehicles,
      state.nodes,
      state.inspections,
      state.simMinute,
    )
  }

  const prevSynergyCount = state.synergyLinks.length
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  if (state.synergyLinks.length > prevSynergyCount) {
    const newest = state.synergyLinks[state.synergyLinks.length - 1]
    if (newest) {
      state.feed.unshift(
        makeFeed(state.simMinute, 'success', 'Fleet Synergy Linked', newest.label),
      )
    }
  }
  state.directives = evaluateTacticalDirectives(state)

  state.score = computeScoreBreakdown(
    state.metrics,
    state.initialMetrics,
    state.sessionsHistory,
    state.inspections,
    state.budgetTotal,
    state.budgetRemaining,
    state.phase,
  )
  recordMetricsPoint(state, forceMetricsPoint)
  state.unlockedAchievements = evaluateAchievements(state, state.unlockedAchievements)
  state.feed = state.feed.slice(0, 24)

  checkMissionCompletion(state)
  return state
}

function recordMetricsPoint(state: GameState, force = false): void {
  const last = state.metricsHistory[state.metricsHistory.length - 1]
  const cur: MetricsPoint = {
    simMinute: Number(state.simMinute.toFixed(1)),
    coveragePct: state.metrics.coveragePct,
    meanUncertainty: state.metrics.meanUncertainty,
    validEpochs: state.metrics.validEpochsTotal,
  }
  if (!last) {
    state.metricsHistory.push(cur)
    return
  }
  const timeDelta = cur.simMinute - last.simMinute
  const meaningfulChange =
    Math.abs(cur.coveragePct - last.coveragePct) >= 0.8 ||
    Math.abs(cur.meanUncertainty - last.meanUncertainty) >= 0.015
  if (force || timeDelta >= 2.0 || (timeDelta >= 0.5 && meaningfulChange)) {
    if (Math.abs(cur.simMinute - last.simMinute) < 0.05) {
      state.metricsHistory[state.metricsHistory.length - 1] = cur
    } else {
      state.metricsHistory.push(cur)
      if (state.metricsHistory.length > 96) {
        // Uniformly thin interior points instead of truncating early mission history
        const thinned: MetricsPoint[] = [state.metricsHistory[0]]
        for (let i = 1; i < state.metricsHistory.length - 1; i += 2) {
          thinned.push(state.metricsHistory[i])
        }
        thinned.push(state.metricsHistory[state.metricsHistory.length - 1])
        state.metricsHistory = thinned
      }
    }
  }
}

function checkMissionCompletion(state: GameState): void {
  if (state.phase !== 'active') return

  const obj = state.scenario.objectives
  const validSessionsCount = state.sessionsHistory.filter((s) => s.validEpochs > 0).length
  const objectivesMet =
    state.metrics.coveragePct >= obj.targetCoveragePct &&
    state.metrics.meanUncertainty <= obj.maxMeanUncertainty &&
    state.metrics.trueAnomaliesConfirmed >= obj.minConfirmedAnomalies &&
    validSessionsCount >= obj.minVehicleDeployments

  if (objectivesMet && state.scenario.mode !== 'sandbox') {
    finalizeMission(
      state,
      'won',
      `Regional monitoring objectives achieved in ${Math.round(state.simMinute)} simulated minutes!`,
    )
    return
  }

  const outOfTime = state.simMinute >= state.timeLimitMin
  const noActiveVehicles = state.vehicles.every(
    (v) => v.status !== 'traveling' && v.status !== 'sampling',
  )
  const lowestCost = 3
  const outOfResources =
    state.budgetRemaining < lowestCost && state.fieldTeamsRemaining === 0 && noActiveVehicles

  if (outOfTime || outOfResources) {
    if (objectivesMet) {
      finalizeMission(
        state,
        'won',
        'Monitoring objectives achieved within the operational window!',
      )
    } else if (state.scenario.mode === 'sandbox') {
      finalizeMission(
        state,
        'won',
        'Sandbox simulation window completed. Review your comparison against random deployment or adjust parameters to replay.',
      )
    } else {
      const missing: string[] = []
      if (state.metrics.coveragePct < obj.targetCoveragePct) {
        missing.push(`coverage ${state.metrics.coveragePct.toFixed(0)}%/${obj.targetCoveragePct}%`)
      }
      if (state.metrics.meanUncertainty > obj.maxMeanUncertainty) {
        missing.push(`uncertainty ${state.metrics.meanUncertainty.toFixed(2)} (target ≤ ${obj.maxMeanUncertainty})`)
      }
      if (state.metrics.trueAnomaliesConfirmed < obj.minConfirmedAnomalies) {
        missing.push(`field confirmations ${state.metrics.trueAnomaliesConfirmed}/${obj.minConfirmedAnomalies}`)
      }
      finalizeMission(
        state,
        'lost',
        `${outOfTime ? 'Observation window closed' : 'Budget & field teams exhausted'} before meeting all targets (${missing.join(', ')}).`,
      )
    }
  }
}

export function finalizeMission(
  state: GameState,
  outcome: 'won' | 'lost',
  reason: string,
): void {
  state.phase = outcome
  state.paused = true
  state.endReason = reason
  const prevSynergyCount = state.synergyLinks.length
  state.synergyLinks = evaluateFleetSynergyLinks(
    state.stations,
    state.sessionsHistory,
    state.vehicles,
    state.nodes,
    state.simMinute,
  )
  if (state.synergyLinks.length > prevSynergyCount) {
    const newest = state.synergyLinks[state.synergyLinks.length - 1]
    if (newest) {
      state.feed.unshift(
        makeFeed(state.simMinute, 'success', 'Fleet Synergy Linked', newest.label),
      )
    }
  }
  state.directives = evaluateTacticalDirectives(state)

  state.score = computeScoreBreakdown(
    state.metrics,
    state.initialMetrics,
    state.sessionsHistory,
    state.inspections,
    state.budgetTotal,
    state.budgetRemaining,
    outcome,
  )
  const isSandbox = state.scenario.mode === 'sandbox'
  state.baselineComparison = runBaselineComparison(
    state.cells,
    state.stations,
    state.nodes,
    state.vehicles,
    state.metrics,
    state.score,
    state.initialMetrics,
    state.seed,
    state.budgetTotal - state.budgetRemaining,
    Math.max(20, state.simMinute),
    state.fieldTeamsTotal,
    isSandbox ? state.sandboxConfig.receiverQualityScale : 1,
    isSandbox ? state.sandboxConfig.noiseScale : 1,
    isSandbox ? state.sandboxConfig.satelliteAvailabilityScale : 1,
  )
  state.unlockedAchievements = evaluateAchievements(state, state.unlockedAchievements)
  state.feed.unshift(
    makeFeed(state.simMinute, outcome === 'won' ? 'success' : 'alert', outcome === 'won' ? 'Mission Complete' : 'Mission Incomplete', reason),
  )
}

export function evaluateCurrentComparison(prevState: GameState): GameState {
  const state = cloneStateShallowForMutation(prevState)
  const isSandbox = state.scenario.mode === 'sandbox'
  state.baselineComparison = runBaselineComparison(
    state.cells,
    state.stations,
    state.nodes,
    state.vehicles,
    state.metrics,
    state.score,
    state.initialMetrics,
    state.seed,
    Math.max(10, state.budgetTotal - state.budgetRemaining),
    Math.max(20, state.simMinute),
    state.fieldTeamsTotal,
    isSandbox ? state.sandboxConfig.receiverQualityScale : 1,
    isSandbox ? state.sandboxConfig.noiseScale : 1,
    isSandbox ? state.sandboxConfig.satelliteAvailabilityScale : 1,
  )
  state.unlockedAchievements = evaluateAchievements(state, state.unlockedAchievements)
  return state
}

export function setSimulationSpeed(state: GameState, speed: SimulationSpeed): GameState {
  return {
    ...state,
    speed,
    paused: speed === 0,
  }
}

export function toggleSimulationPause(state: GameState): GameState {
  if (state.paused) {
    return {
      ...state,
      paused: false,
      speed: state.speed === 0 ? state.scenario.defaultSpeed : state.speed,
    }
  }
  return { ...state, paused: true }
}

export function setVehicleDuration(
  state: GameState,
  vehicleId: string,
  duration: ParkingDurationMin,
): GameState {
  return {
    ...state,
    vehicles: state.vehicles.map((v) =>
      v.id === vehicleId ? { ...v, selectedDuration: duration } : v,
    ),
  }
}
