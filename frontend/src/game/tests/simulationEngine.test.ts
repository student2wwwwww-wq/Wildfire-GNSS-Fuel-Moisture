// Unit & integration tests for Firewatch: The Parking Network simulation engine.
// Run with: node --test frontend/src/game/tests/simulationEngine.test.ts

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearFleet,
  createGameState,
  deployVehicle,
  dispatchFieldTeam,
  evaluateCurrentComparison,
  previewDeployment,
  recallVehicle,
  setSimulationSpeed,
  tickSimulation,
  toggleSimulationPause,
  undoLastAction,
} from '../engine/SimulationEngine.ts'
import { expectedEpochsForDuration } from '../engine/ObservationEngine.ts'

test('deterministic seed reproduces identical environment and initial metrics', () => {
  const a = createGameState('quick_play_santa_barbara')
  const b = createGameState('quick_play_santa_barbara')
  assert.equal(a.seed, b.seed)
  assert.equal(a.metrics.coveragePct, b.metrics.coveragePct)
  assert.equal(a.metrics.meanUncertainty, b.metrics.meanUncertainty)
  assert.deepEqual(
    a.cells.map((c) => c.trueMoisturePct),
    b.cells.map((c) => c.trueMoisturePct),
  )
  // Unobserved cells must stay null (never pretend unknown = dry)
  const unobserved = a.cells.filter((c) => c.monitorable && !c.observed)
  assert.ok(unobserved.length > 50, 'should have significant blind spots initially')
  for (const c of unobserved) {
    assert.equal(c.estimatedMoisturePct, null)
  }
})

test('invalid placement rejects ocean, closed roads, buildings, and rough trailhead for sedan', () => {
  const state = createGameState('challenge_drought_shift')
  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const unsupported = state.vehicles.find((v) => v.spec.capability === 'UNSUPPORTED')!

  // Ocean drop (south of coastline)
  const ocean = previewDeployment(state, sedan.id, 420, 610, 10)
  assert.equal(ocean.valid, false)
  assert.match(ocean.reason, /Ocean/i)

  // Closed road
  const closedNode = state.nodes.find((n) => n.closed)!
  const closedDrop = previewDeployment(state, sedan.id, closedNode.x, closedNode.y, 10)
  assert.equal(closedDrop.valid, false)
  assert.match(closedDrop.reason, /closed|prohibited/i)

  // Rough backcountry trailhead blocked for Aurora Sedan
  const roughNode = state.nodes.find((n) => n.roughAccess && !n.closed)!
  const roughDrop = previewDeployment(state, sedan.id, roughNode.x, roughNode.y, 10)
  assert.equal(roughDrop.valid, false)
  assert.match(roughDrop.reason, /high-clearance/i)

  // UNSUPPORTED vehicle blocked from scientific deployment
  const validNode = state.nodes.find((n) => !n.closed && !n.roughAccess && n.kind !== 'depot')!
  const unsupDrop = previewDeployment(state, unsupported.id, validNode.x, validNode.y, 10)
  assert.equal(unsupDrop.valid, false)
  assert.match(unsupDrop.reason, /UNSUPPORTED/i)
})

test('multi-vehicle deployment accumulates 15s GNSS epochs with attenuation formula and updates coverage', () => {
  let state = createGameState('quick_play_santa_barbara')
  state = setSimulationSpeed(state, 180) // Demo speed: 3 sim min/sec

  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const pvtVan = state.vehicles.find((v) => v.spec.capability === 'PVT_ONLY')!

  const covStart = state.metrics.coveragePct
  const uncStart = state.metrics.meanUncertainty

  const d1 = deployVehicle(state, suv.id, 'gibraltar_crest', 10)
  assert.equal(d1.ok, true)
  state = d1.state

  const d2 = deployVehicle(state, pickup.id, 'refugio_pass', 5)
  assert.equal(d2.ok, true)
  state = d2.state

  const d3 = deployVehicle(state, pvtVan.id, 'mission_canyon', 5)
  assert.equal(d3.ok, true)
  state = d3.state

  // Verify multiple vehicles remain simultaneously active on the map
  const activeCount = state.vehicles.filter((v) => v.status === 'traveling' || v.status === 'sampling').length
  assert.equal(activeCount, 3)

  // Advance simulation ~35 simulated minutes (12s real at 180x)
  for (let i = 0; i < 60; i++) {
    state = tickSimulation(state, 0.25)
  }

  // Verify sessions completed with exact expected attempted epochs
  assert.ok(state.sessionsHistory.length >= 3, 'all 3 sessions should complete')
  const suvSession = state.sessionsHistory.find((s) => s.vehicleId === suv.id)!
  assert.equal(suvSession.attemptedEpochs, expectedEpochsForDuration(10)) // 40 epochs
  assert.ok(suvSession.validEpochs > 0, 'RAW_OBSERVABLES should yield valid epochs')
  // Check attenuation identity: A_corrected == A_raw - b0 - b_frame
  for (const sample of suvSession.samples.filter((s) => s.valid)) {
    const expected = Number((sample.aRawDb - sample.b0Db - sample.bFrameDb).toFixed(3))
    assert.ok(Math.abs(sample.aCorrectedDb - expected) <= 0.002)
  }

  // PVT_ONLY van must generate 0 valid scientific observations
  const pvtSession = state.sessionsHistory.find((s) => s.vehicleId === pvtVan.id)!
  assert.equal(pvtSession.validEpochs, 0)
  assert.equal(pvtSession.rejectBreakdown.CAPABILITY_PVT_ONLY, 20)

  // Network coverage increased and mean uncertainty dropped
  assert.ok(state.metrics.coveragePct > covStart + 10, `expected coverage gain (${covStart} -> ${state.metrics.coveragePct})`)
  assert.ok(state.metrics.meanUncertainty < uncStart - 0.05)
})

test('undo, recall, pause/resume, clearFleet, and field inspection work cleanly', () => {
  let state = createGameState('quick_play_santa_barbara')
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const budgetBefore = state.budgetRemaining

  const dep = deployVehicle(state, suv.id, 'gibraltar_crest', 10)
  assert.equal(dep.ok, true)
  state = dep.state
  assert.ok(state.budgetRemaining < budgetBefore)

  // Undo restores budget and idle state
  state = undoLastAction(state)
  assert.equal(state.budgetRemaining, budgetBefore)
  assert.equal(state.vehicles.find((v) => v.id === suv.id)!.status, 'available')

  // Redeploy, pause, verify time freezes while paused
  state = deployVehicle(state, suv.id, 'gibraltar_crest', 5).state
  state = toggleSimulationPause(state)
  assert.equal(state.paused, true)
  const tPaused = state.simMinute
  state = tickSimulation(state, 1.0)
  assert.equal(state.simMinute, tPaused)

  // Resume and let sampling complete
  state = toggleSimulationPause(state)
  state = setSimulationSpeed(state, 180)
  for (let i = 0; i < 45; i++) state = tickSimulation(state, 0.25)

  // Dispatch field team to highest-priority observed cell
  const bestCell = [...state.cells]
    .filter((c) => c.monitorable && c.observed && !c.inspected)
    .sort((a, b) => b.priorityScore - a.priorityScore)[0]
  assert.ok(bestCell)
  const insp = dispatchFieldTeam(state, bestCell.index)
  assert.equal(insp.ok, true)
  state = insp.state
  assert.equal(state.inspections.length, 1)
  assert.equal(state.cells[bestCell.index].inspected, true)

  // Recall and clear fleet
  state = recallVehicle(state, suv.id)
  assert.equal(state.vehicles.find((v) => v.id === suv.id)!.status, 'available')
  state = clearFleet(state)
  assert.ok(state.vehicles.every((v) => v.status === 'available'))
})

test('station outage event disables SYNZ and baseline comparison compares 3 strategies deterministically', () => {
  let state = createGameState('challenge_station_outage')
  state = setSimulationSpeed(state, 180)
  assert.equal(state.stations.find((s) => s.id === 'st_synez')!.online, true)

  // Deploy vehicles to ridge & backcountry
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const ev = state.vehicles.find((v) => v.spec.archetype === 'drift_ev')!
  state = deployVehicle(state, pickup.id, 'mono_canyon', 10).state
  state = deployVehicle(state, suv.id, 'refugio_pass', 10).state
  state = deployVehicle(state, ev.id, 'romero_canyon', 10).state

  for (let i = 0; i < 65; i++) state = tickSimulation(state, 0.25)

  // SYNZ outage triggered at simMinute 22
  assert.equal(state.stations.find((s) => s.id === 'st_synez')!.online, false)

  // Evaluate deterministic baseline comparison
  state = evaluateCurrentComparison(state)
  assert.ok(state.baselineComparison)
  const comp = state.baselineComparison!
  assert.equal(comp.rows.length, 3)
  const [fixedRow, randRow, playerRow] = comp.rows
  assert.equal(fixedRow.strategy, 'fixed_only')
  assert.equal(randRow.strategy, 'random_fleet')
  assert.equal(playerRow.strategy, 'player_network')
  assert.ok(playerRow.coveragePct > fixedRow.coveragePct)
})

test('quick play scenario can be won cleanly and reaches mission completion', () => {
  let state = createGameState('quick_play_santa_barbara')
  state = setSimulationSpeed(state, 180)
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const ev = state.vehicles.find((v) => v.spec.archetype === 'drift_ev')!

  state = deployVehicle(state, pickup.id, 'mono_canyon', 10).state
  state = deployVehicle(state, suv.id, 'refugio_pass', 10).state
  state = deployVehicle(state, sedan.id, 'romero_canyon', 10).state
  state = deployVehicle(state, ev.id, 'san_marcos_pass', 10).state

  for (let i = 0; i < 80; i++) state = tickSimulation(state, 0.25)

  // Dispatch field team to highest-priority observed cell
  const topPriority = [...state.cells]
    .filter((c) => c.monitorable && c.observed && !c.inspected)
    .sort((a, b) => b.priorityScore - a.priorityScore)[0]
  state = dispatchFieldTeam(state, topPriority.index).state

  assert.equal(state.phase, 'won', `expected win, got ${state.phase}: cov=${state.metrics.coveragePct}, unc=${state.metrics.meanUncertainty}, conf=${state.metrics.trueAnomaliesConfirmed}`)
  assert.ok(state.baselineComparison !== null)
  assert.ok(state.unlockedAchievements.includes('first_observation'))
  // Realistic balance: fixed stations start < 45% and 4 strategic vehicles push past 58% without trivial 100%
  assert.ok(state.initialMetrics.coveragePct < 45, `initial coverage too high: ${state.initialMetrics.coveragePct}`)
  assert.ok(state.metrics.coveragePct >= 58 && state.metrics.coveragePct <= 92, `final coverage out of balanced range: ${state.metrics.coveragePct}`)
})

test('mission failure triggers when observation window closes without meeting objectives', () => {
  let state = createGameState('challenge_drought_shift')
  state = setSimulationSpeed(state, 180)
  for (let i = 0; i < 120; i++) {
    state = tickSimulation(state, 0.5)
    if (state.phase !== 'active') break
  }
  assert.equal(state.phase, 'lost')
  assert.ok(state.endReason && state.endReason.length > 10)
  assert.ok(state.baselineComparison !== null)
})

test('repeat visits to the same parking spot exhibit diminishing returns and sandbox honors custom seed', () => {
  let state = createGameState('sandbox_custom', {
    seed: 991122,
    vehicleCount: 8,
    defaultDuration: 5,
    vegetationPattern: 'ridge_stress',
  })
  assert.equal(state.seed, 991122)
  assert.equal(state.vehicles.length, 8)
  state = setSimulationSpeed(state, 180)

  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const firstPreview = previewDeployment(state, suv.id, state.nodes.find((n) => n.id === 'gibraltar_crest')!.x, state.nodes.find((n) => n.id === 'gibraltar_crest')!.y, 5)
  state = deployVehicle(state, suv.id, 'gibraltar_crest', 5).state
  for (let i = 0; i < 40; i++) state = tickSimulation(state, 0.25)

  const secondPreview = previewDeployment(state, suv.id, state.nodes.find((n) => n.id === 'gibraltar_crest')!.x, state.nodes.find((n) => n.id === 'gibraltar_crest')!.y, 5)
  assert.ok(secondPreview.estimatedNewCells < firstPreview.estimatedNewCells, 'repeat visit must yield fewer new cells')
  assert.ok(secondPreview.diminishingReturnPct > firstPreview.diminishingReturnPct)
})
