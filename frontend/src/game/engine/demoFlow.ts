// Interactive Guided Judge & Presentation Demo Flow Engine.
// Executes real SimulationEngine actions (zero fabricated metrics) across
// customizable presentation tracks so judges or presenters can walk through
// the full blind-spot loop in 90 seconds or inspect specific scientific modules.

import type {
  GameState,
  MapLayerId,
  ScenarioId,
} from '../models/types.ts'
import {
  createGameState,
  deployVehicle,
  dispatchFieldTeam,
  evaluateCurrentComparison,
  previewDeployment,
  setSimulationSpeed,
  tickSimulation,
} from './SimulationEngine.ts'

export type DemoTrackId = 'hackathon_pitch' | 'science_integrity' | 'us_landforms_tour'

export type DemoActionId =
  | 'reset_level_1'
  | 'deploy_specialty_fleet'
  | 'advance_epochs_live'
  | 'dispatch_top_field_team'
  | 'show_firms_and_outage'
  | 'open_strategy_benchmark'
  | 'demonstrate_capability_gating'
  | 'inspect_uncertainty_layer'
  | 'switch_sierra_canopy'
  | 'switch_columbia_rain_shadow'
  | 'open_us_firms_selector'

export type ProvenanceTag =
  | 'SIMULATED DATA'
  | 'MODEL ESTIMATES'
  | 'LIVE WILDFIRE CONTEXT'
  | 'REAL HISTORICAL DATA'
  | 'PLANNED HARDWARE'

export interface DemoStepSpec {
  id: string
  title: string
  shortLabel: string
  durationSec: number
  provenance: ProvenanceTag
  narration: string
  actionLabel: string
  actionId: DemoActionId
  recommendedLayer: MapLayerId
  recommendedTab?: 'fleet' | 'telemetry' | 'feed'
  openResultsModal?: boolean
  openUsMapModal?: boolean
  showRealDataLink?: boolean
}

export interface DemoTrackSpec {
  id: DemoTrackId
  name: string
  subtitle: string
  steps: DemoStepSpec[]
}

export const DEMO_TRACKS: DemoTrackSpec[] = [
  {
    id: 'hackathon_pitch',
    name: '90s Hackathon Pitch',
    subtitle: 'Full end-to-end Firewatch GNSS story for judges',
    steps: [
      {
        id: 'pitch_blind_spot',
        title: '1. After the Headlines: The Monitoring Blind Spot',
        shortLabel: 'Blind Spot',
        durationSec: 14,
        provenance: 'SIMULATED DATA',
        narration:
          'Fixed stations cover only ~28% of coastal foothills; hatched grey cells remain unknown blind spots. Never displayed as fake moisture.',
        actionLabel: 'Reset Level 1 · Coverage View',
        actionId: 'reset_level_1',
        recommendedLayer: 'coverage',
        recommendedTab: 'fleet',
      },
      {
        id: 'pitch_multi_vehicle',
        title: '2. Every Car Can Help: Multi-Specialty Fleet Dispatch',
        shortLabel: 'Deploy Fleet',
        durationSec: 16,
        provenance: 'PLANNED HARDWARE',
        narration:
          'Dispatches 3 RAW_OBSERVABLES vehicles (Boreal SUV, Canyon Pickup, Drift EV) into blind spots plus 1 PVT_ONLY van to prove strict capability gating.',
        actionLabel: 'Deploy 4-Vehicle Fleet (180×)',
        actionId: 'deploy_specialty_fleet',
        recommendedLayer: 'vehicle_contribution',
        recommendedTab: 'fleet',
      },
      {
        id: 'pitch_signal_physics',
        title: '3. Dual-Receiver Attenuation Physics & Polar Skyplot',
        shortLabel: 'GNSS Physics',
        durationSec: 16,
        provenance: 'SIMULATED DATA',
        narration:
          'Advances real 15-second GNSS epochs computing A_corrected = (C/N0_ref − C/N0_test) − b0 − b_frame(az,el). Inspect the live polar skyplot and time series on the right.',
        actionLabel: 'Collect Epochs & Open Telemetry',
        actionId: 'advance_epochs_live',
        recommendedLayer: 'uncertainty',
        recommendedTab: 'telemetry',
      },
      {
        id: 'pitch_field_verify',
        title: '4. Moisture Reconstruction & Field Verification Team',
        shortLabel: 'Field Verify',
        durationSec: 15,
        provenance: 'MODEL ESTIMATES',
        narration:
          'Switches to reconstructed Moisture and sends a virtual field team to the top flagged dry pocket — turning vehicle sensing into targeted field sampling.',
        actionLabel: 'Verify Top Flagged Cell',
        actionId: 'dispatch_top_field_team',
        recommendedLayer: 'moisture',
        recommendedTab: 'telemetry',
      },
      {
        id: 'pitch_live_firms',
        title: '5. Live NASA FIRMS Context & U.S. Landform Outage',
        shortLabel: 'FIRMS & U.S.',
        durationSec: 14,
        provenance: 'LIVE WILDFIRE CONTEXT',
        narration:
          'Switches to Fire Context showing live NASA FIRMS VIIRS 24h satellite hotspots (context only, never ignition predictions) and Colorado Front Range station outage.',
        actionLabel: 'Jump to Lv 3 Front Range + FIRMS',
        actionId: 'show_firms_and_outage',
        recommendedLayer: 'fire_context',
        recommendedTab: 'fleet',
      },
      {
        id: 'pitch_benchmark',
        title: '6. Reproducible 3-Strategy Proof & Real Historical Archive',
        shortLabel: 'Benchmark',
        durationSec: 15,
        provenance: 'REAL HISTORICAL DATA',
        narration:
          'Runs a deterministic same-seed benchmark comparing Fixed Stations Only vs Random Fleet vs Your Directed Network, with direct link to real EarthScope PBO H2O & Dryad LFMC evidence.',
        actionLabel: 'Open 3-Strategy Benchmark',
        actionId: 'open_strategy_benchmark',
        recommendedLayer: 'coverage',
        recommendedTab: 'fleet',
        openResultsModal: true,
        showRealDataLink: true,
      },
    ],
  },
  {
    id: 'science_integrity',
    name: 'Science & Physics Deep Dive',
    subtitle: 'Capability gating, calibration equation, uncertainty σ, and benchmarks',
    steps: [
      {
        id: 'sci_gating',
        title: '1. Hardware Capability Gating (RAW vs PVT_ONLY vs UNSUPPORTED)',
        shortLabel: 'Capability',
        durationSec: 16,
        provenance: 'PLANNED HARDWARE',
        narration:
          'Deploys one RAW_OBSERVABLES SUV alongside one PVT_ONLY van. Only RAW_OBSERVABLES yields calibrated C/N0 epochs; PVT_ONLY logs 0 valid scientific epochs.',
        actionLabel: 'Run RAW vs PVT_ONLY Test',
        actionId: 'demonstrate_capability_gating',
        recommendedLayer: 'vehicle_contribution',
        recommendedTab: 'telemetry',
      },
      {
        id: 'sci_attenuation',
        title: '2. 15s Epoch Skyplot & b0 / b_frame(az,el) Calibration',
        shortLabel: 'Calibration',
        durationSec: 16,
        provenance: 'SIMULATED DATA',
        narration:
          'Inspect per-epoch elevation angles, QC screening gates (elevation mask, multipath, reference match), and raw vs corrected attenuation curves.',
        actionLabel: 'Run 40 Simulated Epochs',
        actionId: 'advance_epochs_live',
        recommendedLayer: 'satellites',
        recommendedTab: 'telemetry',
      },
      {
        id: 'sci_uncertainty',
        title: '3. Gaussian Kernel Uncertainty σ & Unknown Hatching',
        shortLabel: 'Uncertainty σ',
        durationSec: 15,
        provenance: 'MODEL ESTIMATES',
        narration:
          'Precision scales as √(valid epochs) with diminishing repeat-visit returns. Cells with σ ≥ 0.78 stay hatched UNKNOWN rather than fabricating moisture.',
        actionLabel: 'Highlight Uncertainty Layer',
        actionId: 'inspect_uncertainty_layer',
        recommendedLayer: 'uncertainty',
        recommendedTab: 'telemetry',
      },
      {
        id: 'sci_benchmark',
        title: '4. Deterministic Seeded Baseline Comparison',
        shortLabel: 'Proof',
        durationSec: 15,
        provenance: 'REAL HISTORICAL DATA',
        narration:
          'Evaluates Fixed Stations Only, Seeded Random Fleet, and Your Network under identical seed, budget, and environmental truth.',
        actionLabel: 'Compute Seeded Benchmark',
        actionId: 'open_strategy_benchmark',
        recommendedLayer: 'coverage',
        recommendedTab: 'fleet',
        openResultsModal: true,
        showRealDataLink: true,
      },
    ],
  },
  {
    id: 'us_landforms_tour',
    name: 'U.S. Landforms & Live FIRMS',
    subtitle: 'Procedural terrain synthesis across 4 distinct U.S. fire regimes',
    steps: [
      {
        id: 'us_sb',
        title: '1. Coastal Chaparral — Santa Barbara, CA',
        shortLabel: 'Coastal CA',
        durationSec: 12,
        provenance: 'SIMULATED DATA',
        narration:
          'Pacific marine layer meets dry Santa Ynez ridges with smooth marching-squares elevation contours and directional NW hillshade.',
        actionLabel: 'Load Lv 1 Coastal Chaparral',
        actionId: 'reset_level_1',
        recommendedLayer: 'terrain',
        recommendedTab: 'fleet',
      },
      {
        id: 'us_sierra',
        title: '2. Alpine Conifer Basin — Lake Tahoe, CA',
        shortLabel: 'Sierra Basin',
        durationSec: 14,
        provenance: 'SIMULATED DATA',
        narration:
          'High-elevation alpine lake surrounded by dense pine canopy (~1,900–2,980 m) that rewards Boreal SUV moisture SNR precision.',
        actionLabel: 'Load Lv 2 Sierra Basin',
        actionId: 'switch_sierra_canopy',
        recommendedLayer: 'terrain',
        recommendedTab: 'fleet',
      },
      {
        id: 'us_gorge',
        title: '3. Extreme Rain Shadow — Columbia River Gorge, OR/WA',
        shortLabel: 'Gorge OR/WA',
        durationSec: 14,
        provenance: 'SIMULATED DATA',
        narration:
          'Cascade Crest splits lush Douglas fir west slopes from arid eastern sagebrush across one dramatic volcanic river canyon.',
        actionLabel: 'Load Lv 4 Columbia Gorge',
        actionId: 'switch_columbia_rain_shadow',
        recommendedLayer: 'moisture',
        recommendedTab: 'fleet',
      },
      {
        id: 'us_firms',
        title: '4. Click-Anywhere U.S. Map + Live NASA FIRMS Hotspots',
        shortLabel: 'Live FIRMS',
        durationSec: 15,
        provenance: 'LIVE WILDFIRE CONTEXT',
        narration:
          'Open the interactive U.S. Map with live 15-min refreshed NASA FIRMS VIIRS 24h clusters — click any active corridor to synthesize a deterministic monitoring scenario.',
        actionLabel: 'Open Interactive U.S. FIRMS Map',
        actionId: 'open_us_firms_selector',
        recommendedLayer: 'fire_context',
        recommendedTab: 'fleet',
        openUsMapModal: true,
      },
    ],
  },
]

export interface DemoActionOutcome {
  state: GameState
  summary: string
  openResultsModal?: boolean
  openUsMapModal?: boolean
}

function pickDistinctBlindNodes(state: GameState, roughAllowed: boolean, excludeIds: Set<string>, count: number) {
  return state.nodes
    .filter(
      (n) =>
        n.kind !== 'depot' &&
        !n.closed &&
        !excludeIds.has(n.id) &&
        (roughAllowed || !n.roughAccess),
    )
    .sort((a, b) => {
      const da = Math.min(...state.stations.map((s) => Math.hypot(a.x - s.x, a.y - s.y)))
      const db = Math.min(...state.stations.map((s) => Math.hypot(b.x - s.x, b.y - s.y)))
      return db - da
    })
    .slice(0, count)
}

/**
 * Executes a real SimulationEngine action for a guided demo step.
 * Never fabricates telemetry, coverage, or benchmark numbers.
 */
export function executeDemoStepAction(
  currentState: GameState,
  actionId: DemoActionId,
  existingAchievements: GameState['unlockedAchievements'] = [],
): DemoActionOutcome {
  const switchTo = (id: ScenarioId) => createGameState(id, undefined, existingAchievements)

  switch (actionId) {
    case 'reset_level_1': {
      const next = switchTo('level_1_santa_barbara')
      return {
        state: next,
        summary: `Loaded ${next.scenario.title} (Seed #${next.seed}) with ${next.metrics.coveragePct.toFixed(1)}% fixed-station baseline coverage.`,
      }
    }

    case 'deploy_specialty_fleet': {
      let next =
        currentState.phase !== 'active' || currentState.scenario.id !== 'level_1_santa_barbara'
          ? switchTo('level_1_santa_barbara')
          : currentState
      next = setSimulationSpeed(next, 180)
      const usedNodes = new Set<string>(
        next.vehicles.map((v) => v.targetNodeId).filter((id): id is string => Boolean(id)),
      )
      const order: Array<{ archetype: string; rough: boolean; duration: 5 | 10 }> = [
        { archetype: 'boreal_suv', rough: true, duration: 10 },
        { archetype: 'canyon_pickup', rough: true, duration: 10 },
        { archetype: 'drift_ev', rough: false, duration: 10 },
        { archetype: 'evergreen_van', rough: false, duration: 5 },
      ]
      let deployed = 0
      for (const spec of order) {
        const veh = next.vehicles.find(
          (v) => v.spec.archetype === spec.archetype && v.status === 'available',
        )
        if (!veh) continue
        const candidates = pickDistinctBlindNodes(next, spec.rough, usedNodes, 3)
        for (const node of candidates) {
          const check = previewDeployment(next, veh.id, node.x, node.y, spec.duration)
          if (check.valid && check.nodeId) {
            const res = deployVehicle(next, veh.id, check.nodeId, spec.duration)
            if (res.ok) {
              next = res.state
              usedNodes.add(check.nodeId)
              deployed += 1
              break
            }
          }
        }
      }
      // Focus the Boreal SUV so telemetry charts immediately show a RAW_OBSERVABLES vehicle
      const suv = next.vehicles.find((v) => v.spec.archetype === 'boreal_suv')
      if (suv) next = { ...next, selectedVehicleId: suv.id }
      return {
        state: next,
        summary:
          deployed > 0
            ? `Dispatched ${deployed} vehicles along the road graph at 180× demo speed (3 RAW_OBSERVABLES + 1 PVT_ONLY).`
            : 'Active fleet is already deployed — running simulation at 180× demo speed.',
      }
    }

    case 'demonstrate_capability_gating': {
      let next = switchTo('level_1_santa_barbara')
      next = setSimulationSpeed(next, 180)
      const used = new Set<string>()
      const suv = next.vehicles.find((v) => v.spec.archetype === 'boreal_suv')
      const van = next.vehicles.find((v) => v.spec.capability === 'PVT_ONLY')
      if (suv) {
        const target = pickDistinctBlindNodes(next, true, used, 1)[0]
        if (target) {
          next = deployVehicle(next, suv.id, target.id, 10).state
          used.add(target.id)
        }
      }
      if (van) {
        const target = pickDistinctBlindNodes(next, false, used, 1)[0]
        if (target) {
          next = deployVehicle(next, van.id, target.id, 5).state
          used.add(target.id)
        }
      }
      for (let i = 0; i < 45; i++) {
        if (next.phase !== 'active') break
        next = tickSimulation(next, 0.25)
      }
      if (next.phase === 'active') {
        next = setSimulationSpeed(next, 30)
      }
      if (suv) next = { ...next, selectedVehicleId: suv.id }
      return {
        state: next,
        summary: `Simulated RAW vs PVT_ONLY: ${next.metrics.validEpochsTotal} valid RAW epochs recorded; PVT_ONLY van recorded 0 scientific epochs.`,
      }
    }

    case 'advance_epochs_live': {
      let next = currentState
      if (next.phase !== 'active') {
        next = executeDemoStepAction(next, 'deploy_specialty_fleet', existingAchievements).state
      }
      const epochsBefore = next.metrics.validEpochsTotal
      // Ensure at least one RAW_OBSERVABLES vehicle has meaningful sampling work remaining
      const hasPendingRawWork = next.vehicles.some((v) => {
        if (v.spec.capability !== 'RAW_OBSERVABLES') return false
        if (v.status === 'traveling') return true
        if (v.status === 'sampling' && v.activeSession) {
          return v.activeSession.durationMin * 4 - v.activeSession.attemptedEpochs >= 15
        }
        return false
      })
      if (!hasPendingRawWork) {
        const usedNodes = new Set<string>([
          ...next.vehicles.map((v) => v.targetNodeId).filter((id): id is string => Boolean(id)),
          ...next.sessionsHistory.map((s) => s.nodeId),
        ])
        const candidateVeh =
          next.vehicles.find(
            (v) => v.spec.capability === 'RAW_OBSERVABLES' && v.status === 'available',
          ) ??
          next.vehicles.find(
            (v) => v.spec.capability === 'RAW_OBSERVABLES' && v.status === 'completed',
          ) ??
          null
        if (candidateVeh) {
          const targets = pickDistinctBlindNodes(
            next,
            candidateVeh.spec.canAccessRoughTrailhead,
            usedNodes,
            4,
          )
          let deployedExtra = false
          for (const node of targets) {
            const check = previewDeployment(next, candidateVeh.id, node.x, node.y, 10)
            if (check.valid && check.nodeId) {
              const res = deployVehicle(next, candidateVeh.id, check.nodeId, 10)
              if (res.ok) {
                next = res.state
                deployedExtra = true
                break
              }
            }
          }
          if (!deployedExtra && next.vehicles.every((v) => v.status === 'available' && v.history.length === 0)) {
            next = executeDemoStepAction(next, 'deploy_specialty_fleet', existingAchievements).state
          }
        }
      }
      next = setSimulationSpeed(next, 180)
      for (let i = 0; i < 70; i++) {
        if (next.phase !== 'active') break
        next = tickSimulation(next, 0.25)
      }
      // Step speed back to 30x after fast-forward so the clock doesn't race to timeout while inspecting charts
      if (next.phase === 'active') {
        next = setSimulationSpeed(next, 30)
      }
      const rawWithData =
        [...next.vehicles]
          .filter(
            (v) =>
              v.spec.capability === 'RAW_OBSERVABLES' &&
              ((v.activeSession?.samples.length ?? 0) > 0 || v.history.length > 0),
          )
          .sort(
            (a, b) =>
              (b.activeSession?.samples.length ?? b.history.at(-1)?.samples.length ?? 0) -
              (a.activeSession?.samples.length ?? a.history.at(-1)?.samples.length ?? 0),
          )[0] ?? next.vehicles[0]
      if (rawWithData) next = { ...next, selectedVehicleId: rawWithData.id }
      const addedEpochs = Math.max(0, next.metrics.validEpochsTotal - epochsBefore)
      return {
        state: next,
        summary: `Collected +${addedEpochs} valid 15s epochs (${next.metrics.validEpochsTotal} total) — coverage at ${next.metrics.coveragePct.toFixed(1)}% (mean σ ${next.metrics.meanUncertainty.toFixed(2)}).`,
      }
    }

    case 'dispatch_top_field_team': {
      let next = currentState
      if (next.metrics.validEpochsTotal === 0) {
        next = executeDemoStepAction(next, 'advance_epochs_live', existingAchievements).state
      }
      if (next.phase === 'active' && next.fieldTeamsRemaining > 0) {
        const bestCell = [...next.cells]
          .filter((c) => c.monitorable && c.observed && !c.inspected)
          .sort((a, b) => b.priorityScore - a.priorityScore)[0]
        if (bestCell) {
          const res = dispatchFieldTeam(next, bestCell.index)
          next = res.state
          return {
            state: next,
            summary: res.ok
              ? `Field team verified ${res.record?.nodeName}: ${res.record?.confirmedDryAnomaly ? 'Dry anomaly confirmed' : 'Normal foliage'} (${res.record?.trueMoisturePct.toFixed(1)}% synthetic truth).`
              : res.message,
          }
        }
      }
      return {
        state: next,
        summary: `Field verification status: ${next.metrics.trueAnomaliesConfirmed} dry anomalies confirmed across ${next.inspections.length} inspection(s).`,
      }
    }

    case 'inspect_uncertainty_layer': {
      let next = currentState
      const highUncObserved = [...next.cells]
        .filter((c) => c.monitorable && c.observed)
        .sort((a, b) => b.priorityScore - a.priorityScore)[0]
      if (highUncObserved) {
        next = { ...next, inspectedCellIndex: highUncObserved.index }
      }
      return {
        state: next,
        summary: `Mean posterior uncertainty σ is ${next.metrics.meanUncertainty.toFixed(2)} across ${next.metrics.monitorableCells} monitorable cells.`,
      }
    }

    case 'show_firms_and_outage': {
      let next = switchTo('level_3_front_range')
      next = setSimulationSpeed(next, 180)
      const used = new Set<string>()
      const dispatchPlan: Array<{ arch: string; rough: boolean }> = [
        { arch: 'canyon_pickup', rough: true },
        { arch: 'boreal_suv', rough: true },
        { arch: 'drift_ev', rough: false },
        { arch: 'aurora_sedan', rough: false },
      ]
      for (const item of dispatchPlan) {
        const veh = next.vehicles.find((v) => v.spec.archetype === item.arch)
        if (!veh) continue
        const target = pickDistinctBlindNodes(next, item.rough, used, 1)[0]
        if (target) {
          const res = deployVehicle(next, veh.id, target.id, 10)
          if (res.ok) {
            next = res.state
            used.add(target.id)
          }
        }
      }
      for (let i = 0; i < 65; i++) {
        if (next.phase !== 'active') break
        next = tickSimulation(next, 0.25)
      }
      const bestCell = [...next.cells]
        .filter((c) => c.monitorable && c.observed && !c.inspected)
        .sort((a, b) => b.priorityScore - a.priorityScore)[0]
      if (bestCell && next.phase === 'active' && next.fieldTeamsRemaining > 0) {
        next = dispatchFieldTeam(next, bestCell.index).state
      }
      if (next.phase === 'active') {
        next = setSimulationSpeed(next, 30)
      }
      return {
        state: next,
        summary: `Level 3 Front Range outage response: High Divide station offline, 4-vehicle fleet lifted coverage to ${next.metrics.coveragePct.toFixed(1)}% (mean σ ${next.metrics.meanUncertainty.toFixed(2)}).`,
      }
    }

    case 'switch_sierra_canopy': {
      const next = switchTo('level_2_sierra_tahoe')
      return {
        state: next,
        summary: `Loaded Level 2 Sierra Nevada Basin (${next.region.elevationRangeM[0]}–${next.region.elevationRangeM[1]} m alpine conifer relief).`,
      }
    }

    case 'switch_columbia_rain_shadow': {
      let next = switchTo('level_4_columbia_gorge')
      next = setSimulationSpeed(next, 180)
      const sedan = next.vehicles.find((v) => v.spec.archetype === 'aurora_sedan')
      if (sedan) {
        const target = pickDistinctBlindNodes(next, false, new Set(), 1)[0]
        if (target) next = deployVehicle(next, sedan.id, target.id, 10).state
      }
      for (let i = 0; i < 40; i++) {
        if (next.phase !== 'active') break
        next = tickSimulation(next, 0.25)
      }
      if (next.phase === 'active') {
        next = setSimulationSpeed(next, 30)
      }
      return {
        state: next,
        summary: `Loaded Level 4 Columbia River Gorge — observe the west-to-east rain-shadow moisture gradient across the canyon.`,
      }
    }

    case 'open_us_firms_selector': {
      return {
        state: currentState,
        summary: 'Opened U.S. Campaign & Live NASA FIRMS Hotspot Selector — click any active thermal cluster or U.S. coordinate.',
        openUsMapModal: true,
      }
    }

    case 'open_strategy_benchmark': {
      let next = currentState
      if (next.metrics.validEpochsTotal === 0) {
        next = executeDemoStepAction(next, 'advance_epochs_live', existingAchievements).state
      }
      next = evaluateCurrentComparison(next)
      return {
        state: next,
        summary:
          next.baselineComparison?.summary ??
          'Computed reproducible 3-strategy benchmark on the active seed.',
        openResultsModal: true,
      }
    }
  }
}
