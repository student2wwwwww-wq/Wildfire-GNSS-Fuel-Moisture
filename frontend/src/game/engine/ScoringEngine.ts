// Transparent, mathematically documented scoring engine, achievements,
// and reproducible baseline benchmark (Fixed Stations vs Random Fleet vs Player).

import type {
  AchievementDef,
  AchievementId,
  BaselineBenchmarkRow,
  BaselineComparison,
  EnvironmentCell,
  FieldInspectionRecord,
  FixedStation,
  GameState,
  NetworkMetrics,
  ObservationSession,
  ParkingDurationMin,
  RoadNode,
  ScoreBreakdown,
  TacticalDirective,
  VehicleState,
} from '../models/types.ts'
import { recomputeSpatialFields } from './CoverageEngine.ts'
import { advanceSessionEpochs, createObservationSession, expectedEpochsForDuration } from './ObservationEngine.ts'
import { SeededRng, clamp } from './prng.ts'
import { durationCost } from './VehicleEngine.ts'

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_observation',
    title: 'First Observation',
    description: 'Complete your first valid RAW_OBSERVABLES parking session.',
  },
  {
    id: 'blind_spot_discovered',
    title: 'Blind Spot Discovered',
    description: 'Reveal a previously unobserved dry vegetation anomaly outside fixed station reach.',
  },
  {
    id: 'network_builder',
    title: 'Network Builder',
    description: 'Operate at least 3 vehicles across distinct regional monitoring nodes.',
  },
  {
    id: 'efficient_sampling',
    title: 'Efficient Sampling',
    description: 'Confirm a genuine synthetic dry anomaly using a virtual field verification team.',
  },
  {
    id: 'complete_regional_survey',
    title: 'Complete Regional Survey',
    description: 'Reach at least 72% regional monitoring coverage across monitorable terrain.',
  },
  {
    id: 'precision_planner',
    title: 'Precision Planner',
    description: 'Outperform the deterministic random volunteer fleet baseline on the same seed.',
  },
  {
    id: 'synergy_architect',
    title: 'Cross-Calibration Architect',
    description: 'Pair complementary RAW_OBSERVABLES specialties nearby to form a cross-calibration or outage relay link.',
  },
  {
    id: 'directive_commander',
    title: 'Field Operations Lead',
    description: 'Complete all 3 secondary tactical directives in a single regional mission.',
  },
]

/**
 * Computes a normalized 0..100 score across 7 transparent scientific dimensions:
 *   - Coverage (24%)
 *   - Uncertainty Reduction vs Fixed-Only Baseline (22%)
 *   - Observation Efficiency (valid/attempted QC ratio) (10%)
 *   - Field Sampling Accuracy (confirmed dry anomalies vs wasted teams) (18%)
 *   - Observation Freshness (8%)
 *   - Redundancy Balance (penalizes pure over-stacking without new area) (6%)
 *   - Synthetic Reconstruction Accuracy (12%)
 */
export function computeScoreBreakdown(
  metrics: NetworkMetrics,
  initialMetrics: NetworkMetrics,
  sessions: ObservationSession[],
  inspections: FieldInspectionRecord[],
  budgetTotal: number,
  budgetRemaining: number,
  phase: GameState['phase'],
): ScoreBreakdown {
  const coverageScore = Math.round(clamp((metrics.coveragePct / 82) * 100, 0, 100))

  const uncDrop = Math.max(0, initialMetrics.meanUncertainty - metrics.meanUncertainty)
  const targetDrop = Math.max(0.18, initialMetrics.meanUncertainty - 0.34)
  const uncertaintyReductionScore = Math.round(clamp((uncDrop / targetDrop) * 100, 0, 100))

  const observationEfficiencyScore =
    metrics.attemptedEpochsTotal > 0
      ? Math.round(clamp(metrics.observationEfficiency * 100, 0, 100))
      : 0

  let fieldSamplingScore = 0
  if (inspections.length > 0) {
    const confirmed = inspections.filter((i) => i.confirmedDryAnomaly).length
    const precision = confirmed / inspections.length
    const recallBoost = Math.min(1, confirmed / 2)
    fieldSamplingScore = Math.round(clamp((precision * 0.55 + recallBoost * 0.45) * 100, 0, 100))
  }

  const freshnessScore = Math.round(clamp(metrics.meanFreshness * 100, 0, 100))

  // Redundancy balance rewards moderate corroboration (~20–45%) while penalizing stacking one lot repeatedly
  const uniqueNodes = new Set(sessions.filter((s) => s.validEpochs > 0).map((s) => s.nodeId)).size
  const validSessions = sessions.filter((s) => s.validEpochs > 0).length
  const spreadRatio = validSessions > 0 ? uniqueNodes / validSessions : 0
  const budgetEfficiency =
    budgetTotal > 0 ? clamp(1 - (budgetTotal - budgetRemaining) / (budgetTotal * 1.4), 0.3, 1) : 1
  const synergyBonus = Math.min(14, (metrics.activeSynergyLinks ?? 0) * 7)
  const redundancyBalanceScore = Math.round(
    clamp((spreadRatio * 0.7 + budgetEfficiency * 0.3) * 100 + synergyBonus, 0, 100),
  )

  const rmse = metrics.fullFieldRmse
  const baseRmse = Math.max(8, initialMetrics.fullFieldRmse)
  const rmseGain = clamp((baseRmse - rmse) / Math.max(3.5, baseRmse * 0.48), 0, 1)
  const reconstructionAccuracyScore = Math.round(rmseGain * 100)

  const totalScore = Math.round(
    coverageScore * 0.24 +
      uncertaintyReductionScore * 0.22 +
      observationEfficiencyScore * 0.1 +
      fieldSamplingScore * 0.18 +
      freshnessScore * 0.08 +
      redundancyBalanceScore * 0.06 +
      reconstructionAccuracyScore * 0.12,
  )

  let rating: ScoreBreakdown['rating'] = 'Incomplete'
  if (phase === 'won' || totalScore >= 52) {
    if (totalScore >= 86) rating = 'S'
    else if (totalScore >= 74) rating = 'A'
    else if (totalScore >= 60) rating = 'B'
    else rating = 'C'
  }

  return {
    coverageScore,
    uncertaintyReductionScore,
    observationEfficiencyScore,
    fieldSamplingScore,
    freshnessScore,
    redundancyBalanceScore,
    reconstructionAccuracyScore,
    totalScore,
    rating,
  }
}

export function evaluateAchievements(
  state: GameState,
  existing: AchievementId[],
): AchievementId[] {
  const unlocked = new Set<AchievementId>(existing)
  const validSessions = state.sessionsHistory.filter((s) => s.validEpochs > 0)

  if (validSessions.length >= 1) {
    unlocked.add('first_observation')
  }

  const blindSpotAnomalyFound = state.cells.some(
    (c) => c.observedByVehicle && !c.observedByStation && c.priorityScore >= 0.46,
  )
  if (blindSpotAnomalyFound) {
    unlocked.add('blind_spot_discovered')
  }

  const distinctVehicles = new Set(validSessions.map((s) => s.vehicleId)).size
  const distinctNodes = new Set(validSessions.map((s) => s.nodeId)).size
  if (distinctVehicles >= 3 && distinctNodes >= 3) {
    unlocked.add('network_builder')
  }

  if (state.inspections.some((i) => i.confirmedDryAnomaly)) {
    unlocked.add('efficient_sampling')
  }

  if (state.metrics.coveragePct >= 72) {
    unlocked.add('complete_regional_survey')
  }

  if (state.baselineComparison?.playerBeatsRandom && state.score.totalScore >= 62) {
    unlocked.add('precision_planner')
  }

  if ((state.synergyLinks?.length ?? 0) >= 1 || state.metrics.activeSynergyLinks >= 1) {
    unlocked.add('synergy_architect')
  }

  if (
    state.directives &&
    state.directives.length >= 3 &&
    state.directives.every((d) => d.met)
  ) {
    unlocked.add('directive_commander')
  }

  return Array.from(unlocked)
}

/**
 * Evaluates 3 secondary tactical directives (multi-objective trade-offs across budget reserve,
 * complementary vehicle cross-calibration/relay synergy, and surgical field/QC precision).
 */
export function evaluateTacticalDirectives(
  state: Pick<
    GameState,
    'scenario' | 'budgetTotal' | 'budgetRemaining' | 'metrics' | 'synergyLinks'
  >,
): TacticalDirective[] {
  const obj = state.scenario.objectives
  const reserveTarget = Math.max(8, Math.round(state.budgetTotal * 0.17))
  const coverageReady = state.metrics.coveragePct >= obj.targetCoveragePct
  const budgetMet = coverageReady && state.budgetRemaining >= reserveTarget

  const hasOutage = Boolean(
    state.scenario.stationOutages && Object.keys(state.scenario.stationOutages).length > 0,
  )
  const targetLinks = state.scenario.levelNumber === 1 ? 1 : 2
  const linkCount = state.synergyLinks.length
  const synergyMet = hasOutage
    ? linkCount >= 1 && (state.metrics.outageRelayActive || linkCount >= targetLinks)
    : linkCount >= targetLinks

  const qcPct = Math.round(state.metrics.observationEfficiency * 100)
  const surgicalMet =
    state.metrics.trueAnomaliesConfirmed >= obj.minConfirmedAnomalies &&
    state.metrics.falsePositivesInspected === 0 &&
    state.metrics.attemptedEpochsTotal >= 20 &&
    state.metrics.observationEfficiency >= 0.78

  return [
    {
      id: 'dir_budget_reserve',
      title: 'Lean Dispatch Reserve',
      detail: `Meet ${obj.targetCoveragePct}% coverage while preserving ≥ ${reserveTarget} cr reserve.`,
      rewardGp: 1,
      met: budgetMet,
      progressLabel: `${state.budgetRemaining}/${reserveTarget} cr`,
    },
    {
      id: 'dir_fleet_synergy',
      title: hasOutage ? 'Outage Relay & Synergy' : 'Cross-Calibrated Fleet',
      detail: hasOutage
        ? 'Bridge the offline station zone with a mobile relay or ≥ 2 complementary vehicle links.'
        : `Pair ≥ ${targetLinks} complementary RAW specialties across nearby nodes (+22% Δσ).`,
      rewardGp: 1,
      met: synergyMet,
      progressLabel: state.metrics.outageRelayActive
        ? `Relay + ${linkCount} link${linkCount === 1 ? '' : 's'}`
        : `${linkCount}/${targetLinks} links`,
    },
    {
      id: 'dir_surgical_qc',
      title: 'Surgical QC & Ground-Truth',
      detail: 'Confirm required anomalies with 0 false dispatches and ≥ 78% valid GNSS QC.',
      rewardGp: 1,
      met: surgicalMet,
      progressLabel: `${qcPct}% QC · ${state.metrics.falsePositivesInspected} false`,
    },
  ]
}

/**
 * Reproducible head-to-head comparison on the exact same synthetic environment,
 * seed, budget, fleet capability, and time horizon:
 *   1. Fixed Monitoring Stations Only
 *   2. Random Volunteer Fleet (deterministic seeded random parking)
 *   3. Player-Directed Network
 */
export function runBaselineComparison(
  baseCells: EnvironmentCell[],
  stations: FixedStation[],
  nodes: RoadNode[],
  vehicles: VehicleState[],
  playerMetrics: NetworkMetrics,
  playerScore: ScoreBreakdown,
  initialMetrics: NetworkMetrics,
  seed: number,
  budgetUsed: number,
  simDurationMin: number,
  fieldTeamsTotal: number,
  receiverQualityScale: number,
  noiseScale: number,
  satScale: number,
): BaselineComparison {
  // 1. Fixed stations only (clone cells to avoid mutating live state)
  const fixedCells: EnvironmentCell[] = baseCells.map((c) => ({
    ...c,
    inspected: false,
    inspectionConfirmedAnomaly: null,
  }))
  const fixedMetrics = recomputeSpatialFields(fixedCells, stations, [], [], nodes, [], simDurationMin)
  const fixedScore = computeScoreBreakdown(fixedMetrics, initialMetrics, [], [], Math.max(1, budgetUsed), Math.max(1, budgetUsed), 'active')

  // 2. Deterministic random volunteer deployment using the same fleet & budget
  const randomCells: EnvironmentCell[] = baseCells.map((c) => ({
    ...c,
    inspected: false,
    inspectionConfirmedAnomaly: null,
  }))
  const rng = new SeededRng(seed ^ 0x7c9a3d5)
  const validNodes = nodes.filter((n) => n.kind !== 'depot' && !n.closed)
  const capableVehicles = vehicles.filter((v) => v.spec.capability === 'RAW_OBSERVABLES')
  const effectiveBudget = Math.max(14, budgetUsed)
  let remBudget = effectiveBudget
  const randomSessions: ObservationSession[] = []
  const durations: ParkingDurationMin[] = [5, 10, 20]

  let attempts = 0
  while (remBudget >= 4 && capableVehicles.length > 0 && validNodes.length > 0 && attempts < 28) {
    attempts += 1
    const v = capableVehicles[rng.int(0, capableVehicles.length - 1)]
    const eligibleNodes = validNodes.filter((n) => !n.roughAccess || v.spec.canAccessRoughTrailhead)
    if (eligibleNodes.length === 0) break
    const node = eligibleNodes[rng.int(0, eligibleNodes.length - 1)]
    const duration = durations[rng.int(0, durations.length - 1)]
    const cost = durationCost(v.spec.deploymentCost, duration)
    if (cost > remBudget) continue
    remBudget -= cost

    const cell = randomCells[node.cellRow * 24 + node.cellCol]
    const startedAt = rng.range(2, Math.max(10, simDurationMin - duration))
    const sessionParams = {
      seed: seed + attempts * 131,
      sessionId: `rand_${attempts}`,
      vehicleId: v.id,
      spec: v.spec,
      node,
      cell,
      stations,
      durationMin: duration,
      startedAtSimMin: startedAt,
      receiverQualityScale,
      noiseScale,
      satScale,
    }
    const session = createObservationSession(sessionParams)
    advanceSessionEpochs(session, sessionParams, expectedEpochsForDuration(duration), startedAt + duration)
    session.completedAtSimMin = startedAt + duration
    randomSessions.push(session)
  }

  // Random field team inspections from top observed cells
  recomputeSpatialFields(randomCells, stations, randomSessions, [], nodes, [], simDurationMin)
  const randomInspections: FieldInspectionRecord[] = []
  const observedPool = randomCells.filter((c) => c.monitorable && c.observed)
  for (let i = 0; i < Math.min(fieldTeamsTotal, observedPool.length); i++) {
    const pick = observedPool[rng.int(0, observedPool.length - 1)]
    pick.inspected = true
    const confirmed = pick.trueAnomalyScore >= 0.48
    pick.inspectionConfirmedAnomaly = confirmed
    randomInspections.push({
      id: `rand_insp_${i}`,
      teamIndex: i + 1,
      cellIndex: pick.index,
      nodeName: `Grid (${pick.col},${pick.row})`,
      x: pick.x,
      y: pick.y,
      dispatchedAtSimMin: simDurationMin,
      estimatedMoistureBefore: pick.estimatedMoisturePct,
      uncertaintyBefore: pick.uncertainty,
      trueMoisturePct: pick.trueMoisturePct,
      confirmedDryAnomaly: confirmed,
      informationGain: pick.uncertainty,
      summary: confirmed ? 'Confirmed' : 'Normal',
    })
  }

  const randomMetrics = recomputeSpatialFields(
    randomCells,
    stations,
    randomSessions,
    [],
    nodes,
    randomInspections,
    simDurationMin,
  )
  const randomScore = computeScoreBreakdown(
    randomMetrics,
    initialMetrics,
    randomSessions,
    randomInspections,
    effectiveBudget,
    remBudget,
    'active',
  )

  const rows: BaselineBenchmarkRow[] = [
    {
      strategy: 'fixed_only',
      label: 'Fixed Stations Only',
      coveragePct: fixedMetrics.coveragePct,
      meanUncertainty: fixedMetrics.meanUncertainty,
      reconstructionRmse: fixedMetrics.fullFieldRmse,
      anomaliesDetected: 0,
      validEpochs: 0,
      totalScore: fixedScore.totalScore,
    },
    {
      strategy: 'random_fleet',
      label: 'Random Volunteer Fleet',
      coveragePct: randomMetrics.coveragePct,
      meanUncertainty: randomMetrics.meanUncertainty,
      reconstructionRmse: randomMetrics.fullFieldRmse,
      anomaliesDetected: randomMetrics.trueAnomaliesConfirmed,
      validEpochs: randomMetrics.validEpochsTotal,
      totalScore: randomScore.totalScore,
    },
    {
      strategy: 'player_network',
      label: 'Your Directed Network',
      coveragePct: playerMetrics.coveragePct,
      meanUncertainty: playerMetrics.meanUncertainty,
      reconstructionRmse: playerMetrics.fullFieldRmse,
      anomaliesDetected: playerMetrics.trueAnomaliesConfirmed,
      validEpochs: playerMetrics.validEpochsTotal,
      totalScore: playerScore.totalScore,
    },
  ]

  const playerBeatsRandom =
    playerScore.totalScore > randomScore.totalScore ||
    (playerMetrics.coveragePct >= randomMetrics.coveragePct &&
      playerMetrics.meanUncertainty <= randomMetrics.meanUncertainty)

  const covDiff = Number((playerMetrics.coveragePct - randomMetrics.coveragePct).toFixed(1))
  const uncDiff = Number((randomMetrics.meanUncertainty - playerMetrics.meanUncertainty).toFixed(2))
  const summary = playerBeatsRandom
    ? `Your directed placement beat random volunteering (${covDiff >= 0 ? '+' : ''}${covDiff}% coverage, ${uncDiff >= 0 ? `${Math.abs(uncDiff).toFixed(2)} lower` : `${Math.abs(uncDiff).toFixed(2)} higher`} mean σ, score ${playerScore.totalScore} vs ${randomScore.totalScore}) on seed #${seed}.`
    : `Random deployment achieved ${randomMetrics.coveragePct.toFixed(1)}% coverage on seed #${seed}. Spread RAW_OBSERVABLES vehicles into unobserved terrain blind spots to outperform random parking.`

  return {
    seed,
    budgetUsed: effectiveBudget,
    simDurationMin: Math.round(simDurationMin),
    rows,
    playerBeatsRandom,
    summary,
  }
}
