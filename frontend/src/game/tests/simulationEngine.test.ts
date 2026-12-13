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
import {
  advanceSessionEpochs,
  createObservationSession,
  evaluateConstellationWindow,
  expectedEpochsForDuration,
} from '../engine/ObservationEngine.ts'
import { durationCost } from '../engine/VehicleEngine.ts'
import {
  getGrantPoolSummary,
  mergeScenarioResult,
  resetTechUpgrades,
  toggleTechUpgrade,
  unlockTechUpgrade,
  type PlayerProgress,
} from '../storage/progressStore.ts'
import {
  buildHillshadePatches,
  buildTopographicContours,
  computeRegionScaleBar,
  detectRoadBridges,
  geoToRegionWorld,
  haversineKm,
} from '../engine/TerrainContours.ts'
import {
  clusterLiveFirmsHotspots,
  projectLiveHotspotsToRegion,
} from '../engine/firmsProjection.ts'
import { DEMO_TRACKS, executeDemoStepAction } from '../engine/demoFlow.ts'
import { classifyUsCoordinate, regionWorldToGeo } from '../engine/RegionGenerator.ts'
import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'
import type { FireRecord } from '../../types.ts'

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

test('all 5 campaign levels, custom US region, and sandbox include progressive narrative dossiers', () => {
  for (const lvl of CAMPAIGN_LEVELS) {
    assert.ok(lvl.narrative, `${lvl.id} should define a narrative dossier`)
    assert.ok(lvl.narrative!.chapterLabel.includes(`Chapter ${lvl.levelNumber}`), `${lvl.id} chapter label mismatch`)
    assert.ok(lvl.narrative!.headlineGap.length > 30)
    assert.ok(lvl.narrative!.operationalOrder.length > 30)
    assert.ok(lvl.narrative!.debriefWin.length > 30)
    assert.ok(lvl.narrative!.debriefLoss.length > 30)
  }
  const custom = createCustomUsRegionState(38.9, -120.1)
  assert.ok(custom.scenario.narrative?.chapterLabel)
  const sandbox = createGameState('sandbox_custom')
  assert.ok(sandbox.scenario.narrative?.chapterLabel)
})

test('topographic contour engine generates smooth isolines, hillshade, and exact geo-world roundtrip across all landforms', () => {
  for (const lvl of CAMPAIGN_LEVELS) {
    const state = createGameState(lvl.id)
    const contours = buildTopographicContours(state.region, 6)
    assert.ok(contours.length >= 3, `${lvl.id} should produce at least 3 elevation contour levels`)
    const totalSegs = contours.reduce((acc, c) => acc + c.segmentCount, 0)
    assert.ok(totalSegs > 40, `${lvl.id} should generate smooth marching-squares segments (got ${totalSegs})`)
    for (const c of contours) {
      assert.ok(c.elevationM >= state.region.elevationRangeM[0])
      assert.ok(c.elevationM <= state.region.elevationRangeM[1])
      assert.ok(c.pathD.length === 0 || c.pathD.startsWith('M'))
    }

    const shade = buildHillshadePatches(state.region)
    assert.ok(shade.length > 15, `${lvl.id} should emit NW hillshade relief patches`)
    for (const p of shade) {
      assert.ok(p.opacity > 0 && p.opacity <= 0.3)
    }

    // Bridge detection runs cleanly without throwing
    const bridges = detectRoadBridges(state.region, state.nodes, state.edges)
    assert.ok(Array.isArray(bridges))

    // Geo <-> World inverse projection accuracy
    const midGeo = regionWorldToGeo(state.region, 500, 320)
    const roundTrip = geoToRegionWorld(state.region, midGeo.lat, midGeo.lon)
    assert.ok(Math.abs(roundTrip.x - 500) <= 1.2)
    assert.ok(Math.abs(roundTrip.y - 320) <= 1.2)
  }

  // Known Haversine sanity check (~111 km per 1 degree latitude)
  const dist1Deg = haversineKm(34.0, -119.5, 35.0, -119.5)
  assert.ok(dist1Deg > 110 && dist1Deg < 112.5)
})

test('live NASA FIRMS regional projection and spatial clustering handle live records, out-of-bounds, and offline empty arrays', () => {
  const sb = createGameState('level_1_santa_barbara')

  // Offline / empty case
  const offline = projectLiveHotspotsToRegion(sb.region, [], [], null, false)
  assert.equal(offline.isLive, false)
  assert.equal(offline.inRegionHotspots.length, 0)
  assert.equal(offline.nearestHotspot, null)
  assert.deepEqual(clusterLiveFirmsHotspots([], 6), [])

  // Mixed in-viewport + nearby + distant + invalid records
  const sampleRecords: FireRecord[] = [
    {
      id: 'f_in_1',
      source: 'firms_us',
      site_id: 'firms_us:34.480_-119.820',
      lat: sb.region.centerLat + 0.01,
      lon: sb.region.centerLon - 0.02,
      time: '2026-12-13T02:10:00Z',
      updated: '2026-12-13T02:10:00Z',
      event_id: 'e1',
      mode: 'context',
      quality: true,
      metadata: { frp: 18.4, bright_ti4: 338.2, confidence: 'n', daynight: 'D' },
    },
    {
      id: 'f_near_ca',
      source: 'firms_us',
      site_id: 'firms_us:34.950_-119.300',
      lat: 34.95,
      lon: -119.3,
      time: '2026-12-13T02:05:00Z',
      updated: '2026-12-13T02:05:00Z',
      event_id: 'e2',
      mode: 'context',
      quality: true,
      metadata: { frp: 42.0, confidence: 'h' },
    },
    {
      id: 'f_far_co',
      source: 'firms_us',
      site_id: 'firms_us:40.010_-105.400',
      lat: 40.01,
      lon: -105.4,
      time: '2026-12-13T01:55:00Z',
      updated: '2026-12-13T01:55:00Z',
      event_id: 'e3',
      mode: 'context',
      quality: true,
      metadata: { frp: 65.5 },
    },
    {
      id: 'f_invalid_nan',
      source: 'firms_us',
      site_id: 'bad',
      lat: Number.NaN,
      lon: -120,
      time: '2026-12-13T01:00:00Z',
      updated: '2026-12-13T01:00:00Z',
      event_id: 'e4',
      mode: 'context',
      quality: true,
      metadata: {},
    },
  ]

  const proj = projectLiveHotspotsToRegion(sb.region, sampleRecords, [], '2026-12-13T02:15:00Z', true)
  assert.equal(proj.isLive, true)
  assert.equal(proj.inRegionFirmsCount, 1)
  assert.equal(proj.inRegionHotspots.length, 1)
  assert.equal(proj.nearby100KmCount, 2)
  assert.ok(proj.nearestHotspot && proj.nearestHotspot.distanceKm < 5)
  assert.ok(proj.inRegionHotspots[0].x >= 14 && proj.inRegionHotspots[0].x <= 986)
  assert.ok(proj.inRegionHotspots[0].y >= 14 && proj.inRegionHotspots[0].y <= 626)

  const clusters = clusterLiveFirmsHotspots(sampleRecords, 4)
  assert.ok(clusters.length >= 2, 'should separate California and Colorado hotspot clusters')
  assert.ok(clusters.some((c) => c.stateCode === 'CO'))
})

test('metricsHistory tracks network convergence over time and restores cleanly on undo', () => {
  let state = createGameState('level_1_santa_barbara')
  assert.equal(state.metricsHistory.length, 1)
  assert.equal(state.metricsHistory[0].simMinute, 0)

  state = setSimulationSpeed(state, 180)
  const suv = state.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const target = pickNodes(state, true, 1)[0]
  state = deployVehicle(state, suv.id, target.id, 10).state

  for (let i = 0; i < 65; i++) {
    state = tickSimulation(state, 0.25)
  }
  assert.ok(state.metricsHistory.length > 3, 'should accumulate multiple convergence points')
  const latest = state.metricsHistory[state.metricsHistory.length - 1]
  assert.ok(latest.coveragePct > state.metricsHistory[0].coveragePct)
  assert.ok(latest.meanUncertainty < state.metricsHistory[0].meanUncertainty)

  // Undo restores metricsHistory snapshot cleanly
  state = undoLastAction(state)
  assert.equal(state.metricsHistory.length, 1)
})

test('interactive guided judge demo executes real engine actions across all tracks without fabricating telemetry', () => {
  assert.equal(DEMO_TRACKS.length, 3)

  // Walk through entire 90s Hackathon Pitch track
  let state = createGameState('level_1_santa_barbara')
  const pitch = DEMO_TRACKS.find((t) => t.id === 'hackathon_pitch')!
  for (const step of pitch.steps) {
    const out = executeDemoStepAction(state, step.actionId)
    state = out.state
    assert.ok(out.summary.length > 10)
    if (step.actionId === 'deploy_specialty_fleet') {
      const activeVehs = state.vehicles.filter((v) => v.status === 'traveling' || v.status === 'sampling').length
      assert.ok(activeVehs >= 3)
    }
    if (step.actionId === 'advance_epochs_live') {
      assert.ok(state.metrics.validEpochsTotal > 0)
    }
    if (step.actionId === 'show_firms_and_outage') {
      assert.equal(state.scenario.id, 'level_3_front_range')
      assert.equal(state.stations.find((s) => s.id === 'st_synez')!.online, false)
    }
    if (step.actionId === 'open_strategy_benchmark') {
      assert.equal(out.openResultsModal, true)
      assert.ok(state.baselineComparison)
      assert.equal(state.baselineComparison!.rows.length, 3)
    }
  }

  // Verify Science & Physics track capability gating test -> Step 2 actually collects fresh epochs
  const gatingOut = executeDemoStepAction(createGameState('level_1_santa_barbara'), 'demonstrate_capability_gating')
  assert.ok(gatingOut.state.metrics.validEpochsTotal > 0)
  const pvtVeh = gatingOut.state.vehicles.find((v) => v.spec.capability === 'PVT_ONLY')!
  assert.equal(pvtVeh.totalValidEpochs, 0)

  const step2Out = executeDemoStepAction(gatingOut.state, 'advance_epochs_live')
  assert.ok(
    step2Out.state.metrics.validEpochsTotal - gatingOut.state.metrics.validEpochsTotal >= 20,
    `science track step 2 should collect fresh calibrated epochs (delta=${step2Out.state.metrics.validEpochsTotal - gatingOut.state.metrics.validEpochsTotal})`,
  )
})

test('classifyUsCoordinate accurately classifies Great Basin, Gulf Coast, Midwest, and Mountain West states without fallthrough bugs', () => {
  const cases: Array<[number, number, string, string]> = [
    [39.5, -117.0, 'NV', 'sky_island_desert'],
    [36.5, -116.8, 'NV', 'sky_island_desert'],
    [29.97, -90.88, 'LA', 'appalachian_piedmont'],
    [30.1, -93.21, 'LA', 'appalachian_piedmont'],
    [31.29, -87.83, 'AL', 'appalachian_piedmont'],
    [32.5, -83.5, 'GA', 'appalachian_piedmont'],
    [31.58, -103.56, 'TX', 'sky_island_desert'],
    [29.73, -95.07, 'TX', 'appalachian_piedmont'],
    [33.06, -93.17, 'AR', 'appalachian_piedmont'],
    [35.5, -97.5, 'OK', 'appalachian_piedmont'],
    [39.3, -111.7, 'UT', 'rocky_front_range'],
    [44.0, -114.5, 'ID', 'rocky_front_range'],
    [41.67, -87.43, 'IN', 'appalachian_piedmont'],
    [39.84, -74.62, 'NJ', 'appalachian_piedmont'],
    [41.68, -122.0, 'CA', 'alpine_conifer_basin'],
  ]
  for (const [lat, lon, expectedState, expectedLandform] of cases) {
    const info = classifyUsCoordinate(lat, lon)
    assert.equal(info.stateCode, expectedState, `(${lat}, ${lon}) expected ${expectedState}, got ${info.stateCode}`)
    assert.equal(info.landform, expectedLandform, `(${lat}, ${lon}) expected ${expectedLandform}, got ${info.landform}`)
  }
})

test('projectLiveHotspotsToRegion filters finalized CAL FIRE records, preserves active CAL FIRE and peak-FRP FIRMS above 80 cap, and computes latitude-accurate scale bars', () => {
  const sb = createGameState('level_1_santa_barbara')
  const gorge = createGameState('level_4_columbia_gorge')

  const sbScale = computeRegionScaleBar(sb.region, 1)
  const gorgeScale = computeRegionScaleBar(gorge.region, 1)
  assert.ok(sbScale.regionWidthKm > 44 && sbScale.regionWidthKm < 51)
  assert.ok(gorgeScale.regionWidthKm > 38 && gorgeScale.regionWidthKm < 43)
  assert.ok(sbScale.regionWidthKm > gorgeScale.regionWidthKm, 'higher latitude should have narrower longitudinal km span')

  const firms85: FireRecord[] = Array.from({ length: 85 }, (_, i) => ({
    id: `f_${i}`,
    source: 'firms_us',
    site_id: `firms_us:${i}`,
    lat: sb.region.centerLat + ((i % 9) - 4) * 0.01,
    lon: sb.region.centerLon + (Math.floor(i / 9) - 4) * 0.02,
    time: '2026-12-13T02:00:00Z',
    updated: '2026-12-13T02:00:00Z',
    event_id: `e_${i}`,
    mode: 'context',
    quality: true,
    metadata: { frp: i === 84 ? 142.5 : 4.2 },
  }))
  const calfireMixed: FireRecord[] = [
    {
      id: 'cf_final_old',
      source: 'calfire',
      site_id: 'cf_old',
      lat: sb.region.centerLat,
      lon: sb.region.centerLon,
      time: '2026-08-01T00:00:00Z',
      updated: '2026-08-05T00:00:00Z',
      event_id: 'cfe_old',
      mode: 'context',
      quality: true,
      metadata: { name: 'Old Contained Fire', final: true },
    },
    {
      id: 'cf_active_1',
      source: 'calfire',
      site_id: 'cf_act',
      lat: sb.region.centerLat + 0.005,
      lon: sb.region.centerLon - 0.005,
      time: '2026-12-13T01:30:00Z',
      updated: '2026-12-13T02:00:00Z',
      event_id: 'cfe_act',
      mode: 'context',
      quality: true,
      metadata: { name: 'Active Ridge Incident', final: false },
    },
  ]

  const proj = projectLiveHotspotsToRegion(sb.region, firms85, calfireMixed, '2026-12-13T02:05:00Z', true)
  assert.equal(proj.inRegionFirmsCount, 85, 'must report true in-region FIRMS count, not capped at 80')
  assert.equal(proj.inRegionCalfireCount, 1, 'must count active CAL FIRE and exclude finalized season incidents')
  assert.equal(proj.inRegionHotspots.length, 80, 'SVG marker render list stays capped at 80')
  assert.ok(proj.inRegionHotspots.some((h) => h.id === 'cf_active_1'), 'active CAL FIRE incident must not be dropped')
  assert.ok(!proj.inRegionHotspots.some((h) => h.id === 'cf_final_old'), 'finalized CAL FIRE incident must be excluded')
  assert.ok(proj.inRegionHotspots.some((h) => h.frp === 142.5), 'peak-FRP FIRMS hotspot must be prioritized above low-FRP points')
})

test('diurnal fuel-moisture drying is frame-rate invariant and rewinds cleanly on undo', () => {
  let fine = createGameState('level_1_santa_barbara')
  let coarse = createGameState('level_1_santa_barbara')
  fine = setSimulationSpeed(fine, 60) // 1 sim min per 1 real sec
  coarse = setSimulationSpeed(coarse, 60)

  const suv = fine.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const spot = pickNodes(fine, true, 1)[0]
  fine = deployVehicle(fine, suv.id, spot.id, 10).state
  coarse = deployVehicle(coarse, coarse.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!.id, spot.id, 10).state

  // Advance exactly 20 real seconds (= 20 sim minutes before T+32m Sundowner event) at 20 fps vs 2 fps
  for (let i = 0; i < 400; i++) fine = tickSimulation(fine, 0.05)
  for (let i = 0; i < 40; i++) coarse = tickSimulation(coarse, 0.5)

  assert.equal(Number(fine.simMinute.toFixed(2)), 20)
  assert.equal(Number(coarse.simMinute.toFixed(2)), 20)
  assert.ok(fine.metrics.meanDiurnalDriftPct > 0.4, 'vegetated cells should continuously dry via afternoon VPD')
  assert.ok(
    Math.abs(fine.metrics.meanDiurnalDriftPct - coarse.metrics.meanDiurnalDriftPct) <= 0.02,
    'diurnal drying must be frame-rate invariant',
  )

  const sampleCell = fine.cells.find((c) => c.monitorable && c.landCover === 'chaparral')!
  assert.ok(sampleCell.trueMoisturePct < sampleCell.initialTrueMoisturePct)

  // Undo rewinds clock and restores exact initial ground-truth moisture
  const rewound = undoLastAction(fine)
  assert.equal(rewound.simMinute, 0)
  const rewoundCell = rewound.cells[sampleCell.index]
  assert.equal(rewoundCell.trueMoisturePct, rewoundCell.initialTrueMoisturePct)
})

test('orbital constellation sky windows cycle through all 3 phases and confer canyon pickup advantage under low-angle mask', () => {
  const seenPhases = new Set<string>()
  for (let m = 0; m < 36; m += 2) {
    const win = evaluateConstellationWindow(m, 202601, 1)
    seenPhases.add(win.phase)
    if (win.phase === 'zenith_cluster') assert.ok(win.pdop < 1.6)
    if (win.phase === 'canyon_occlusion') assert.ok(win.pdop > 2.4)
  }
  assert.equal(seenPhases.size, 3, '36-minute orbital cycle must include nominal, zenith, and canyon occlusion windows')

  // Find a minute in canyon_occlusion for seed 401053 (Front Range canyons)
  let maskMinute = 0
  for (let m = 0; m < 36; m += 1) {
    if (evaluateConstellationWindow(m, 401053, 1).phase === 'canyon_occlusion') {
      maskMinute = m
      break
    }
  }
  const state = createGameState('level_3_front_range')
  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const pickup = state.vehicles.find((v) => v.spec.archetype === 'canyon_pickup')!
  const steepNode = {
    ...pickNodes(state, true, 1)[0],
    horizonClearance: 0.62,
    canopyDensity: 0.55,
  }
  const cell = state.cells[steepNode.cellRow * state.gridCols + steepNode.cellCol]

  const sedanParams = {
    seed: 777001,
    constellationSeed: 401053,
    sessionId: 'test_sedan_mask',
    vehicleId: sedan.id,
    spec: sedan.spec,
    node: steepNode,
    cell,
    stations: state.stations,
    durationMin: 10 as const,
    startedAtSimMin: maskMinute,
    receiverQualityScale: 1,
    noiseScale: 1,
    satScale: 1,
  }
  const pickupParams = {
    ...sedanParams,
    sessionId: 'test_pickup_mask',
    vehicleId: pickup.id,
    spec: pickup.spec,
  }
  const sedanSess = createObservationSession(sedanParams)
  const pickupSess = createObservationSession(pickupParams)
  advanceSessionEpochs(sedanSess, sedanParams, 32, maskMinute + 8)
  advanceSessionEpochs(pickupSess, pickupParams, 32, maskMinute + 8)
  assert.ok(
    pickupSess.validEpochs > sedanSess.validEpochs,
    `Canyon Pickup (${pickupSess.validEpochs}) should retain more valid epochs than 15°-mask Sedan (${sedanSess.validEpochs}) during Canyon Mask`,
  )
})

test('complementary nearby vehicles form cross-calibration synergy links and mobile outage relays', () => {
  let state = createGameState('level_1_santa_barbara')
  state = setSimulationSpeed(state, 180)
  const openNodes = state.nodes.filter((n) => n.kind !== 'depot' && !n.closed && !n.roughAccess)

  // Find a pair of distinct paved nodes within 25..220 world units
  let pair: [typeof openNodes[0], typeof openNodes[0]] | null = null
  for (let i = 0; i < openNodes.length && !pair; i++) {
    for (let j = i + 1; j < openNodes.length; j++) {
      const d = Math.hypot(openNodes[i].x - openNodes[j].x, openNodes[i].y - openNodes[j].y)
      if (d > 25 && d <= 220) {
        pair = [openNodes[i], openNodes[j]]
        break
      }
    }
  }
  assert.ok(pair, 'should find adjacent road nodes within synergy covariance distance')

  const sedan = state.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')!
  const ev = state.vehicles.find((v) => v.spec.archetype === 'drift_ev')!
  state = deployVehicle(state, sedan.id, pair![0].id, 10).state
  // Drag preview before second deployment detects synergy preview
  const preview = previewDeployment(state, ev.id, pair![1].x, pair![1].y, 10)
  assert.equal(preview.valid, true)
  assert.match(preview.synergyPreview ?? '', /Cross-Calibration Synergy/)

  state = deployVehicle(state, ev.id, pair![1].id, 10).state
  for (let i = 0; i < 65; i++) state = tickSimulation(state, 0.25)

  assert.ok(state.synergyLinks.length >= 1, 'should form active cross-calibration link')
  assert.ok(state.metrics.activeSynergyLinks >= 1)
  assert.ok(state.unlockedAchievements.includes('synergy_architect'))
})

test('campaign grant points, tactical directives, and toggleable field tech upgrades modify mission capabilities and refund cleanly', () => {
  const baseLv2 = createGameState('level_2_sierra_tahoe')
  assert.equal(baseLv2.directives.length, 3)

  const upgradedLv2 = createGameState(
    'level_2_sierra_tahoe',
    undefined,
    [],
    ['extended_stipend', 'mobile_oven_kit', 'dual_band_firmware', 'sky_calibration_map'],
  )
  assert.equal(upgradedLv2.budgetTotal, baseLv2.budgetTotal + 10)
  assert.equal(upgradedLv2.fieldTeamsTotal, baseLv2.fieldTeamsTotal + 1)

  const suv = upgradedLv2.vehicles.find((v) => v.spec.archetype === 'boreal_suv')!
  const base20Cost = durationCost(suv.spec.deploymentCost, 20)
  const discounted20Cost = durationCost(suv.spec.deploymentCost, 20, upgradedLv2.activeUpgrades)
  assert.equal(discounted20Cost, base20Cost - 2)

  // Grant Point milestone calculation & non-farming guarantee
  let prog: PlayerProgress = { achievements: [], scenarios: {} }
  prog = mergeScenarioResult(
    prog,
    'level_1_santa_barbara',
    {
      coverageScore: 85,
      uncertaintyReductionScore: 82,
      observationEfficiencyScore: 88,
      fieldSamplingScore: 90,
      freshnessScore: 86,
      redundancyBalanceScore: 80,
      reconstructionAccuracyScore: 84,
      totalScore: 86,
      rating: 'S',
    },
    66,
    true,
    [],
    { beatsRandom: true, directivesMetCount: 3, isSandbox: false },
  )
  const poolAfterFirst = getGrantPoolSummary(prog)
  assert.equal(poolAfterFirst.totalEarnedGp, 7)

  // Replaying the exact same level with a lower score never inflates or double-farms GP
  prog = mergeScenarioResult(
    prog,
    'level_1_santa_barbara',
    {
      coverageScore: 70,
      uncertaintyReductionScore: 70,
      observationEfficiencyScore: 70,
      fieldSamplingScore: 70,
      freshnessScore: 70,
      redundancyBalanceScore: 70,
      reconstructionAccuracyScore: 70,
      totalScore: 70,
      rating: 'B',
    },
    60,
    true,
    [],
    { beatsRandom: false, directivesMetCount: 0, isSandbox: false },
  )
  assert.equal(getGrantPoolSummary(prog).totalEarnedGp, 7)

  // Unlocking, toggling off/on, and refunding upgrades
  prog = unlockTechUpgrade(prog, 'dual_band_firmware') // costs 3 GP
  prog = unlockTechUpgrade(prog, 'extended_stipend') // costs 4 GP
  let summary = getGrantPoolSummary(prog)
  assert.equal(summary.spentGp, 7)
  assert.equal(summary.availableGp, 0)
  assert.equal(summary.activeUpgrades.length, 2)

  prog = toggleTechUpgrade(prog, 'dual_band_firmware')
  summary = getGrantPoolSummary(prog)
  assert.equal(summary.activeUpgrades.length, 1)
  assert.ok(!summary.activeUpgrades.includes('dual_band_firmware'))

  prog = resetTechUpgrades(prog)
  summary = getGrantPoolSummary(prog)
  assert.equal(summary.availableGp, 7)
  assert.equal(summary.activeUpgrades.length, 0)
})
