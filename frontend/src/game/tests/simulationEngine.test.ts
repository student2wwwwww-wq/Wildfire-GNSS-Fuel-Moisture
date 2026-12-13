// Unit & integration tests for Firewatch: The Parking Network simulation engine,
// 5 U.S. landform campaign levels, deterministic U.S. coordinate region generator,
// and vehicle data-specialty mechanics.
// Run with: node --test frontend/src/game/tests/simulationEngine.test.ts

import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearFleet,
  createCustomUsRegionState,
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
import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'

function pickNodes(state: ReturnType<typeof createGameState>, roughAllowed: boolean, count = 4) {
  return state.nodes
    .filter((n) => n.kind !== 'depot' && !n.closed && (roughAllowed || !n.roughAccess))
    .slice(0, count)
}

test('deterministic seed reproduces identical environment and initial metrics', () => {
  const a = createGameState('level_1_santa_barbara')
  const b = createGameState('level_1_santa_barbara')
  assert.equal(a.seed, b.seed)
  assert.equal(a.metrics.coveragePct, b.metrics.coveragePct)
  assert.equal(a.metrics.meanUncertainty, b.metrics.meanUncertainty)
  assert.deepEqual(
    a.cells.map((c) => c.trueMoisturePct),
    b.cells.map((c) => c.trueMoisturePct),
  )
  const unobserved = a.cells.filter((c) => c.monitorable && !c.observed)
  assert.ok(unobserved.length > 50, 'should have significant blind spots initially')
  for (const c of unobserved) {
    assert.equal(c.estimatedMoisturePct, null)
  }
})

test('all 5 U.S. campaign levels generate distinct landforms, elevation profiles, and reachable road graphs', () => {
  assert.equal(CAMPAIGN_LEVELS.length, 5)
  const landforms = new Set<string>()
  const elevRanges: string[] = []
  for (const lvl of CAMPAIGN_LEVELS) {
    const state = createGameState(lvl.id)
    landforms.add(state.region.landform)
    elevRanges.push(`${lvl.stateCode}:${state.region.elevationRangeM.join('-')}`)
    assert.ok(state.nodes.length >= 12, `${lvl.id} should have at least 12 nodes`)
    assert.ok(state.edges.length >= 12, `${lvl.id} should have connected roads`)
    assert.equal(state.stations.length, 3)
    assert.ok(state.initialMetrics.coveragePct > 10 && state.initialMetrics.coveragePct < 55)
    // Verify a 4x4 vehicle can reach an open node
    const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
    const target = pickNodes(state, true, 1)[0]
    const res = deployVehicle(state, suv.id, target.id, 10)
    assert.equal(res.ok, true, `${lvl.id} dispatch failed: ${res.message}`)
  }
  assert.equal(landforms.size, 5, 'all 5 campaign levels must have distinct U.S. landforms')
})

test('custom U.S. coordinate region generator is deterministic for identical (lat, lon) and varies across biomes', () => {
  const wyA = createCustomUsRegionState(44.42, -110.58)
  const wyB = createCustomUsRegionState(44.42, -110.58)
  const nc = createCustomUsRegionState(35.59, -82.55)
  const or = createCustomUsRegionState(45.52, -122.12)

  assert.equal(wyA.seed, wyB.seed)
  assert.deepEqual(
    wyA.cells.map((c) => c.elevationM),
    wyB.cells.map((c) => c.elevationM),
  )
  assert.notEqual(wyA.seed, nc.seed)
  assert.equal(wyA.region.landform, 'rocky_front_range')
  assert.equal(nc.region.landform, 'appalachian_piedmont')
  assert.equal(or.region.landform, 'river_gorge_cascades')
})

test('distinct vehicle data specialties confer real coverage, canyon, moisture, and uncertainty advantages', () => {
  const state = createGameState('level_3_front_range')
  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const ev = state.vehicles.find((v) => v.spec.archetype === 'drift_ev')!

  assert.equal(sedan.spec.specialty, 'freshness_coverage')
  assert.ok(sedan.spec.coverageReachMultiplier > 1.1)
  assert.ok(sedan.spec.freshnessHalfLifeMultiplier > 1.4)

  assert.equal(suv.spec.specialty, 'moisture_precision')
  assert.ok(suv.spec.moistureSnrMultiplier > 1.3)

  assert.equal(pickup.spec.specialty, 'canyon_satellites')
  assert.ok(pickup.spec.minElevationMaskDeg < sedan.spec.minElevationMaskDeg)
  assert.ok(pickup.spec.canyonMultipathResistance < 0.5)

  assert.equal(ev.spec.specialty, 'uncertainty_efficiency')
  assert.ok(ev.spec.uncertaintyGainMultiplier > 1.3)
  assert.ok(ev.spec.deploymentCost < pickup.spec.deploymentCost)
})

test('invalid placement rejects water, closed roads, rough trailhead for sedan, and UNSUPPORTED vehicle', () => {
  const state = createGameState('level_2_sierra_tahoe')
  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const unsupported = state.vehicles.find((v) => v.spec.capability === 'UNSUPPORTED')!

  // Closed road
  const closedNode = state.nodes.find((n) => n.closed)!
  const closedDrop = previewDeployment(state, sedan.id, closedNode.x, closedNode.y, 10)
  assert.equal(closedDrop.valid, false)
  assert.match(closedDrop.reason, /closed|prohibited/i)

  // Rough backcountry trailhead blocked for Aurora Sedan
  const roughNode = state.nodes.find((n) => n.roughAccess && !n.closed)
  if (roughNode) {
    const roughDrop = previewDeployment(state, sedan.id, roughNode.x, roughNode.y, 10)
    assert.equal(roughDrop.valid, false)
    assert.match(roughDrop.reason, /4×4/i)
  }

  // UNSUPPORTED vehicle blocked from scientific deployment
  const validNode = pickNodes(state, false, 1)[0]
  const unsupDrop = previewDeployment(state, unsupported.id, validNode.x, validNode.y, 10)
  assert.equal(unsupDrop.valid, false)
  assert.match(unsupDrop.reason, /UNSUPPORTED/i)

  // Ocean drop in Level 1 (coastal chaparral)
  const lv1 = createGameState('level_1_santa_barbara')
  const lv1Sedan = lv1.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const ocean = previewDeployment(lv1, lv1Sedan.id, 420, 610, 10)
  assert.equal(ocean.valid, false)
  assert.match(ocean.reason, /Ocean|water/i)
})

test('multi-vehicle deployment accumulates 15s GNSS epochs with attenuation formula and updates coverage', () => {
  let state = createGameState('level_1_santa_barbara')
  state = setSimulationSpeed(state, 180)

  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const pvtVan = state.vehicles.find((v) => v.spec.capability === 'PVT_ONLY')!

  const covStart = state.metrics.coveragePct
  const uncStart = state.metrics.meanUncertainty
  const pavedNodes = pickNodes(state, false, 3)
  const allNodes = pickNodes(state, true, 4)

  const d1 = deployVehicle(state, suv.id, allNodes[0].id, 10)
  assert.equal(d1.ok, true)
  state = d1.state

  const d2 = deployVehicle(state, pickup.id, allNodes[1].id, 5)
  assert.equal(d2.ok, true)
  state = d2.state

  const d3 = deployVehicle(state, pvtVan.id, pavedNodes[0].id, 5)
  assert.equal(d3.ok, true)
  state = d3.state

  const activeCount = state.vehicles.filter((v) => v.status === 'traveling' || v.status === 'sampling').length
  assert.equal(activeCount, 3)

  for (let i = 0; i < 75; i++) {
    state = tickSimulation(state, 0.25)
  }

  assert.ok(state.sessionsHistory.length >= 3, 'all 3 sessions should complete')
  const suvSession = state.sessionsHistory.find((s) => s.vehicleId === suv.id)!
  assert.equal(suvSession.attemptedEpochs, expectedEpochsForDuration(10))
  assert.ok(suvSession.validEpochs > 0)
  for (const sample of suvSession.samples.filter((s) => s.valid)) {
    const expected = Number((sample.aRawDb - sample.b0Db - sample.bFrameDb).toFixed(3))
    assert.ok(Math.abs(sample.aCorrectedDb - expected) <= 0.002)
  }

  const pvtSession = state.sessionsHistory.find((s) => s.vehicleId === pvtVan.id)!
  assert.equal(pvtSession.validEpochs, 0)
  assert.equal(pvtSession.rejectBreakdown.CAPABILITY_PVT_ONLY, 20)

  assert.ok(state.metrics.coveragePct > covStart + 8)
  assert.ok(state.metrics.meanUncertainty < uncStart - 0.04)
})

test('undo, recall, pause/resume, clearFleet, and field inspection work cleanly', () => {
  let state = createGameState('level_1_santa_barbara')
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const target = pickNodes(state, true, 1)[0]
  const budgetBefore = state.budgetRemaining

  const dep = deployVehicle(state, suv.id, target.id, 10)
  assert.equal(dep.ok, true)
  state = dep.state
  assert.ok(state.budgetRemaining < budgetBefore)

  state = undoLastAction(state)
  assert.equal(state.budgetRemaining, budgetBefore)
  assert.equal(state.vehicles.find((v) => v.id === suv.id)!.status, 'available')

  state = deployVehicle(state, suv.id, target.id, 5).state
  state = toggleSimulationPause(state)
  assert.equal(state.paused, true)
  const tPaused = state.simMinute
  state = tickSimulation(state, 1.0)
  assert.equal(state.simMinute, tPaused)

  state = toggleSimulationPause(state)
  state = setSimulationSpeed(state, 180)
  for (let i = 0; i < 60; i++) state = tickSimulation(state, 0.25)

  const bestCell = [...state.cells]
    .filter((c) => c.monitorable && c.observed && !c.inspected)
    .sort((a, b) => b.priorityScore - a.priorityScore)[0]
  assert.ok(bestCell)
  const insp = dispatchFieldTeam(state, bestCell.index)
  assert.equal(insp.ok, true)
  state = insp.state
  assert.equal(state.inspections.length, 1)

  state = recallVehicle(state, suv.id)
  assert.equal(state.vehicles.find((v) => v.id === suv.id)!.status, 'available')
  state = clearFleet(state)
  assert.ok(state.vehicles.every((v) => v.status === 'available'))
})

test('level 3 station outage disables st_synez and baseline comparison compares 3 strategies', () => {
  let state = createGameState('level_3_front_range')
  state = setSimulationSpeed(state, 180)
  assert.equal(state.stations.find((s) => s.id === 'st_synez')!.online, true)

  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const ev = state.vehicles.find((v) => v.spec.archetype === 'drift_ev')!
  const allTargets = pickNodes(state, true, 4)
  const pavedTargets = pickNodes(state, false, 3)

  state = deployVehicle(state, pickup.id, allTargets[0].id, 10).state
  state = deployVehicle(state, suv.id, allTargets[1].id, 10).state
  state = deployVehicle(state, ev.id, pavedTargets[0].id, 10).state

  for (let i = 0; i < 75; i++) state = tickSimulation(state, 0.25)

  assert.equal(state.stations.find((s) => s.id === 'st_synez')!.online, false)
  state = evaluateCurrentComparison(state)
  assert.ok(state.baselineComparison)
  const comp = state.baselineComparison!
  assert.equal(comp.rows.length, 3)
  assert.ok(comp.rows[2].coveragePct > comp.rows[0].coveragePct)
})

test('level 1 can be won cleanly, mission failure triggers on timeout, and repeat visits diminish', () => {
  let state = createGameState('level_1_santa_barbara')
  state = setSimulationSpeed(state, 180)
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const ev = state.vehicles.find((v) => v.spec.archetype === 'drift_ev')!

  // Pick 4 distinct blind-spot nodes far from fixed stations
  const blindNodes = state.nodes
    .filter((n) => n.kind !== 'depot' && !n.closed)
    .sort((a, b) => {
      const da = Math.min(...state.stations.map((s) => Math.hypot(a.x - s.x, a.y - s.y)))
      const db = Math.min(...state.stations.map((s) => Math.hypot(b.x - s.x, b.y - s.y)))
      return db - da
    })
  const roughOrAny = blindNodes.slice(0, 2)
  const pavedOnly = blindNodes.filter((n) => !n.roughAccess && !roughOrAny.includes(n)).slice(0, 2)

  state = deployVehicle(state, pickup.id, roughOrAny[0].id, 10).state
  state = deployVehicle(state, suv.id, roughOrAny[1].id, 10).state
  state = deployVehicle(state, sedan.id, pavedOnly[0].id, 10).state
  state = deployVehicle(state, ev.id, pavedOnly[1].id, 10).state

  for (let i = 0; i < 95; i++) state = tickSimulation(state, 0.25)

  const topPriority = [...state.cells]
    .filter((c) => c.monitorable && c.observed && !c.inspected)
    .sort((a, b) => b.priorityScore - a.priorityScore)[0]
  state = dispatchFieldTeam(state, topPriority.index).state

  assert.equal(state.phase, 'won', `expected win, got ${state.phase}: cov=${state.metrics.coveragePct}, unc=${state.metrics.meanUncertainty}, conf=${state.metrics.trueAnomaliesConfirmed}`)

  // Timeout failure check
  let failState = createGameState('level_5_sky_islands')
  failState = setSimulationSpeed(failState, 180)
  for (let i = 0; i < 140; i++) {
    failState = tickSimulation(failState, 0.5)
    if (failState.phase !== 'active') break
  }
  assert.equal(failState.phase, 'lost')

  // Diminishing returns check
  let sb = createGameState('sandbox_custom', { seed: 991122, vehicleCount: 8, defaultDuration: 5 })
  assert.equal(sb.vehicles.length, 8)
  sb = setSimulationSpeed(sb, 180)
  const sbSuv = sb.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const spot = pickNodes(sb, true, 1)[0]
  const firstP = previewDeployment(sb, sbSuv.id, spot.x, spot.y, 5)
  sb = deployVehicle(sb, sbSuv.id, spot.id, 5).state
  for (let i = 0; i < 55; i++) sb = tickSimulation(sb, 0.25)
  const secondP = previewDeployment(sb, sbSuv.id, spot.x, spot.y, 5)
  assert.ok(secondP.estimatedNewCells < firstP.estimatedNewCells)
})
