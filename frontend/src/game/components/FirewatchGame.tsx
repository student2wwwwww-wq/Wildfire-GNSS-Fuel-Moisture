// Firewatch: The Parking Network — Main playable application component.
// Integrates simulation clock, pointer drag-and-drop, keyboard controls,
// WebAudio feedback, IndexedDB persistence, and all three game modes.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  Globe2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type {
  DropValidation,
  GameState,
  MapLayerId,
  ParkingDurationMin,
  SandboxConfig,
  ScenarioId,
  SimulationSpeed,
} from '../models/types.ts'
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
  setVehicleDuration,
  tickSimulation,
  toggleSimulationPause,
  undoLastAction,
} from '../engine/SimulationEngine.ts'
import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'
import { soundFx } from '../audio/soundEffects.ts'
import {
  loadPlayerProgress,
  mergeScenarioResult,
  savePlayerProgress,
  type PlayerProgress,
} from '../storage/progressStore.ts'
import { VehicleTopDownSprite } from '../rendering/VehicleRenderer.tsx'
import { FleetPanel } from './FleetPanel.tsx'
import { GameMap } from './GameMap.tsx'
import { MissionResultsModal } from './MissionResultsModal.tsx'
import { UsRegionSelectorModal } from './UsRegionSelectorModal.tsx'
import '../game.css'

const SPEED_OPTIONS: Array<{ speed: SimulationSpeed; label: string }> = [
  { speed: 1, label: '1×' },
  { speed: 5, label: '5×' },
  { speed: 30, label: '30×' },
  { speed: 60, label: '60×' },
  { speed: 180, label: 'Demo' },
]

function formatSimClock(simMinute: number): string {
  const totalSec = Math.round(simMinute * 60)
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export default function FirewatchGame() {
  const [state, setState] = useState<GameState>(() =>
    createGameState('level_1_santa_barbara'),
  )
  const [activeLayer, setActiveLayer] = useState<MapLayerId>('coverage')
  const [fieldDispatchMode, setFieldDispatchMode] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(true)
  const [showImpact, setShowImpact] = useState(true)
  const [showResultsModal, setShowResultsModal] = useState(false)
  const [showUsMapModal, setShowUsMapModal] = useState(false)
  const [muted, setMuted] = useState(() => soundFx.isMuted())
  const [progress, setProgress] = useState<PlayerProgress>({ achievements: [], scenarios: {} })

  // Drag-and-drop pointer state (works for both desktop mouse and iPhone touch)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [dragState, setDragState] = useState<{
    vehicleId: string
    clientX: number
    clientY: number
    worldPos: { x: number; y: number } | null
    validation: DropValidation | null
  } | null>(null)

  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  const prevPhaseRef = useRef(state.phase)
  const prevSessionsLenRef = useRef(state.sessionsHistory.length)
  const prevEventsCountRef = useRef(0)

  // Load persisted IndexedDB / localStorage progress on mount
  useEffect(() => {
    let active = true
    loadPlayerProgress().then((loaded) => {
      if (!active) return
      setProgress(loaded)
      if (loaded.achievements.length > 0) {
        setState((prev) => ({
          ...prev,
          unlockedAchievements: Array.from(
            new Set([...prev.unlockedAchievements, ...loaded.achievements]),
          ),
        }))
      }
    })
    return () => {
      active = false
    }
  }, [])

  // Simulation loop driven by requestAnimationFrame (throttled state commit at ~20 fps for ultra-smooth low-battery mobile performance)
  useEffect(() => {
    let rafId = 0
    let lastTime = performance.now()
    let accumulator = 0

    const frame = (now: number) => {
      const dtSec = Math.min(0.15, (now - lastTime) / 1000)
      lastTime = now
      accumulator += dtSec
      if (accumulator >= 0.05) {
        const step = accumulator
        accumulator = 0
        setState((prev) => {
          if (prev.paused || prev.speed === 0 || prev.phase !== 'active') return prev
          return tickSimulation(prev, step)
        })
      }
      rafId = requestAnimationFrame(frame)
    }

    rafId = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(rafId)
  }, [])

  // Trigger audio cues, impact toast, and progress persistence on state milestones
  useEffect(() => {
    if (state.sessionsHistory.length > prevSessionsLenRef.current) {
      prevSessionsLenRef.current = state.sessionsHistory.length
      setShowImpact(true)
      soundFx.play('complete')
    }
    const triggeredEvents = state.dynamicEvents.filter((e) => e.triggered).length
    if (triggeredEvents > prevEventsCountRef.current) {
      prevEventsCountRef.current = triggeredEvents
      soundFx.play('alert')
    }
    if (state.phase !== 'active' && prevPhaseRef.current === 'active') {
      prevPhaseRef.current = state.phase
      setShowResultsModal(true)
      setFieldDispatchMode(false)
      soundFx.play(state.phase === 'won' ? 'win' : 'alert')
      const updated = mergeScenarioResult(
        progress,
        state.scenario.id,
        state.score,
        state.metrics.coveragePct,
        state.phase === 'won',
        state.unlockedAchievements,
      )
      setProgress(updated)
      void savePlayerProgress(updated)
    } else if (state.phase === 'active') {
      prevPhaseRef.current = 'active'
    }
  }, [state, progress])

  const clientToWorld = useCallback((clientX: number, clientY: number): { x: number; y: number } | null => {
    const svg = svgRef.current
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null
    }
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const w = pt.matrixTransform(ctm.inverse())
    return { x: w.x, y: w.y }
  }, [])

  // Global window pointer listeners while dragging a vehicle onto the map
  useEffect(() => {
    if (!dragState) return

    const onMove = (e: PointerEvent) => {
      const worldPos = clientToWorld(e.clientX, e.clientY)
      const validation = worldPos
        ? previewDeployment(stateRef.current, dragState.vehicleId, worldPos.x, worldPos.y)
        : null
      setDragState((prev) =>
        prev
          ? { ...prev, clientX: e.clientX, clientY: e.clientY, worldPos, validation }
          : null,
      )
    }

    const onUp = (e: PointerEvent) => {
      const worldPos = clientToWorld(e.clientX, e.clientY)
      if (worldPos) {
        const check = previewDeployment(stateRef.current, dragState.vehicleId, worldPos.x, worldPos.y)
        if (check.valid && check.nodeId) {
          setState((prev) => {
            const res = deployVehicle(prev, dragState.vehicleId, check.nodeId!)
            soundFx.play(res.ok ? 'deploy' : 'invalid')
            return res.state
          })
        } else {
          soundFx.play('invalid')
          // Also record invalid drop reason in feed so user clearly understands why
          setState((prev) => ({
            ...prev,
            feed: [
              {
                id: `drop_err_${Date.now()}`,
                simMinute: Number(prev.simMinute.toFixed(1)),
                tone: 'warning' as const,
                title: 'Placement rejected',
                detail: check.reason,
              },
              ...prev.feed,
            ].slice(0, 24),
          }))
        }
      }
      setDragState(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [dragState, clientToWorld])

  const switchScenario = useCallback(
    (scenarioId: ScenarioId, sandboxOverrides?: Partial<SandboxConfig>) => {
      soundFx.play('click')
      const next = createGameState(scenarioId, sandboxOverrides, progress.achievements)
      prevPhaseRef.current = 'active'
      prevSessionsLenRef.current = 0
      prevEventsCountRef.current = 0
      setState(next)
      setFieldDispatchMode(false)
      setShowResultsModal(false)
      setShowUsMapModal(false)
      setShowOnboarding(true)
      setShowImpact(true)
    },
    [progress.achievements],
  )

  const handleGenerateCustomRegion = useCallback(
    (lat: number, lon: number) => {
      soundFx.play('deploy')
      const next = createCustomUsRegionState(lat, lon, progress.achievements)
      prevPhaseRef.current = 'active'
      prevSessionsLenRef.current = 0
      prevEventsCountRef.current = 0
      setState(next)
      setFieldDispatchMode(false)
      setShowResultsModal(false)
      setShowUsMapModal(false)
      setShowOnboarding(true)
      setShowImpact(true)
    },
    [progress.achievements],
  )

  const handleRestart = useCallback(() => {
    if (state.scenario.id === 'custom_us_region') {
      handleGenerateCustomRegion(state.region.centerLat, state.region.centerLon)
      return
    }
    switchScenario(
      state.scenario.id,
      state.scenario.mode === 'sandbox' ? state.sandboxConfig : undefined,
    )
  }, [
    state.scenario.id,
    state.scenario.mode,
    state.sandboxConfig,
    state.region.centerLat,
    state.region.centerLon,
    switchScenario,
    handleGenerateCustomRegion,
  ])

  const handleDeployAtNode = useCallback((nodeId: string) => {
    setState((prev) => {
      const vehId = prev.selectedVehicleId
      if (!vehId) return prev
      const res = deployVehicle(prev, vehId, nodeId)
      soundFx.play(res.ok ? 'deploy' : 'invalid')
      return res.state
    })
  }, [])

  const handleSelectCell = useCallback(
    (cellIndex: number) => {
      if (fieldDispatchMode) {
        setState((prev) => {
          const res = dispatchFieldTeam(prev, cellIndex)
          if (res.ok) {
            soundFx.play(res.record?.confirmedDryAnomaly ? 'field_confirm' : 'field_normal')
            if (res.state.fieldTeamsRemaining <= 0) setFieldDispatchMode(false)
          } else {
            soundFx.play('invalid')
          }
          return res.state
        })
        return
      }
      setState((prev) => ({ ...prev, inspectedCellIndex: cellIndex }))
    },
    [fieldDispatchMode],
  )

  const handleDeploySelectedToBestSpot = useCallback(() => {
    setState((prev) => {
      const veh =
        prev.vehicles.find((v) => v.id === prev.selectedVehicleId) ??
        prev.vehicles.find((v) => v.spec.capability === 'RAW_OBSERVABLES')
      if (!veh) return prev
      let bestNodeId: string | null = null
      let bestScore = -1
      for (const n of prev.nodes) {
        if (n.kind === 'depot' || n.closed) continue
        // Avoid double-booking a parking lot that another vehicle is already heading to or sampling
        const occupiedOrTargeted = prev.vehicles.some(
          (other) =>
            other.id !== veh.id &&
            (other.targetNodeId === n.id ||
              (other.currentNodeId === n.id && (other.status === 'sampling' || other.status === 'completed'))),
        )
        if (occupiedOrTargeted) continue
        const check = previewDeployment(prev, veh.id, n.x, n.y, veh.selectedDuration)
        if (!check.valid || !check.nodeId) continue
        const candidateScore = check.estimatedNewCells * 2 - check.diminishingReturnPct * 0.05
        if (candidateScore > bestScore) {
          bestScore = candidateScore
          bestNodeId = n.id
        }
      }
      if (!bestNodeId) {
        soundFx.play('invalid')
        return prev
      }
      const res = deployVehicle(prev, veh.id, bestNodeId)
      soundFx.play(res.ok ? 'deploy' : 'invalid')
      return res.state
    })
  }, [])

  const handleDispatchFieldAtBestPriority = useCallback(() => {
    setState((prev) => {
      const bestCell = [...prev.cells]
        .filter((c) => c.monitorable && c.observed && !c.inspected)
        .sort((a, b) => b.priorityScore - a.priorityScore)[0]
      if (!bestCell) {
        soundFx.play('invalid')
        return prev
      }
      const res = dispatchFieldTeam(prev, bestCell.index)
      if (res.ok) {
        soundFx.play(res.record?.confirmedDryAnomaly ? 'field_confirm' : 'field_normal')
      } else {
        soundFx.play('invalid')
      }
      return res.state
    })
  }, [])

  const handleOpenComparison = useCallback(() => {
    soundFx.play('click')
    setState((prev) => evaluateCurrentComparison(prev))
    setShowResultsModal(true)
  }, [])

  // Keyboard shortcuts (Space pause, Z undo, F field team mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return
      }
      if (e.code === 'Space') {
        e.preventDefault()
        setState((prev) => toggleSimulationPause(prev))
      } else if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        if (stateRef.current.undoStack.length > 0 && !e.altKey) {
          setState((prev) => undoLastAction(prev))
        }
      } else if (e.key === 'f' || e.key === 'F') {
        if (stateRef.current.fieldTeamsRemaining > 0 && stateRef.current.phase === 'active') {
          setFieldDispatchMode((v) => !v)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const draggingVehicle = dragState
    ? state.vehicles.find((v) => v.id === dragState.vehicleId) ?? null
    : null

  return (
    <div className="fw-shell">
      {/* Top Game Command Bar */}
      <header className="fw-topbar" aria-label="Simulation mode and metrics">
        <div className="fw-mode-group" role="group" aria-label="Campaign levels and U.S. region generator">
          {CAMPAIGN_LEVELS.map((lvl) => (
            <button
              key={lvl.id}
              type="button"
              className={`fw-mode-pill ${state.scenario.id === lvl.id ? 'active' : ''}`}
              onClick={() => switchScenario(lvl.id)}
              title={`${lvl.title} (${lvl.regionName}, ${lvl.stateCode})`}
            >
              Lv {lvl.levelNumber} · {lvl.stateCode}
            </button>
          ))}
          <button
            type="button"
            className={`fw-mode-pill ${state.scenario.id === 'custom_us_region' ? 'active' : ''}`}
            onClick={() => {
              soundFx.play('click')
              setShowUsMapModal(true)
            }}
            title="Open interactive U.S. map to pick or randomize any region"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Globe2 size={12} />
            U.S. Map
          </button>
          <button
            type="button"
            className={`fw-mode-pill ${state.scenario.id === 'sandbox_custom' ? 'active' : ''}`}
            onClick={() => switchScenario('sandbox_custom', state.sandboxConfig)}
          >
            Sandbox
          </button>
        </div>

        {/* Live Telemetry KPIs */}
        <div className="fw-kpi-strip" aria-live="polite">
          <div className="fw-kpi">
            <span>Coverage</span>
            <strong className={state.metrics.coveragePct >= state.scenario.objectives.targetCoveragePct ? 'good' : ''}>
              {state.metrics.coveragePct.toFixed(1)}%
            </strong>
          </div>
          <div className="fw-kpi">
            <span>
              Uncertainty <i style={{ textTransform: 'none', fontStyle: 'normal' }}>σ</i>
            </span>
            <strong className={state.metrics.meanUncertainty <= state.scenario.objectives.maxMeanUncertainty ? 'good' : ''}>
              {state.metrics.meanUncertainty.toFixed(2)}
            </strong>
          </div>
          <div className="fw-kpi">
            <span>Budget</span>
            <strong className={state.budgetRemaining < 8 ? 'warn' : ''}>
              {state.budgetRemaining}/{state.budgetTotal} cr
            </strong>
          </div>
          <div className="fw-kpi">
            <span>Verified</span>
            <strong className={state.metrics.trueAnomaliesConfirmed >= state.scenario.objectives.minConfirmedAnomalies ? 'good' : ''}>
              {state.metrics.trueAnomaliesConfirmed}/{state.scenario.objectives.minConfirmedAnomalies}
            </strong>
          </div>
          <div className="fw-kpi">
            <span>Sim Clock</span>
            <strong>
              {formatSimClock(state.simMinute)} / {formatSimClock(state.timeLimitMin)}
            </strong>
          </div>
        </div>

        {/* Speed Controls + Utility Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <div className="fw-clock-bar" role="group" aria-label="Simulation speed">
            <button
              type="button"
              className={`fw-speed-btn ${state.paused ? 'active' : ''}`}
              onClick={() => setState((prev) => toggleSimulationPause(prev))}
              title={state.paused ? 'Resume simulation (Space)' : 'Pause simulation (Space)'}
              aria-label={state.paused ? 'Resume' : 'Pause'}
            >
              {state.paused ? <Play size={12} /> : <Pause size={12} />}
            </button>
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.speed}
                type="button"
                className={`fw-speed-btn ${!state.paused && state.speed === opt.speed ? 'active' : ''}`}
                onClick={() => setState((prev) => setSimulationSpeed(prev, opt.speed))}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="fw-icon-btn"
            disabled={state.undoStack.length === 0}
            onClick={() => {
              soundFx.play('click')
              setState((prev) => undoLastAction(prev))
            }}
            title="Undo last deployment or inspection"
          >
            <Undo2 size={13} />
            <span>Undo</span>
          </button>

          <button
            type="button"
            className="fw-icon-btn"
            onClick={() => {
              soundFx.play('click')
              setState((prev) => clearFleet(prev))
            }}
            title="Recall all active vehicles back to hub"
          >
            <Trash2 size={13} />
            <span>Clear</span>
          </button>

          <button type="button" className="fw-icon-btn" onClick={handleRestart} title="Restart current scenario">
            <RotateCcw size={13} />
            <span>Restart</span>
          </button>

          <button
            type="button"
            className="fw-icon-btn accent"
            onClick={handleOpenComparison}
            title="Compare your network against Fixed Stations Only and Random Deployment"
          >
            <BarChart3 size={13} />
            <span>Compare</span>
          </button>

          <button
            type="button"
            className="fw-icon-btn"
            onClick={() => {
              const next = !muted
              setMuted(next)
              soundFx.setMuted(next)
            }}
            title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Interactive Santa Barbara Map + Command Rail */}
      <div className="fw-workspace">
        <GameMap
          state={state}
          activeLayer={activeLayer}
          onChangeLayer={(l) => {
            soundFx.play('click')
            setActiveLayer(l)
          }}
          fieldDispatchMode={fieldDispatchMode}
          onToggleFieldMode={() => {
            soundFx.play('click')
            setFieldDispatchMode((v) => !v)
          }}
          draggingVehicleId={dragState?.vehicleId ?? null}
          dragValidation={dragState?.validation ?? null}
          dragWorldPos={dragState?.worldPos ?? null}
          onSelectVehicle={(id) => {
            soundFx.play('click')
            setState((prev) => ({
              ...prev,
              selectedVehicleId: id,
              onboardingStep: Math.max(prev.onboardingStep, 1),
            }))
          }}
          onSelectNode={(nodeId) => setState((prev) => ({ ...prev, selectedNodeId: nodeId }))}
          onDeployAtNode={handleDeployAtNode}
          onSelectCell={handleSelectCell}
          onDismissOnboarding={() => setShowOnboarding(false)}
          showOnboarding={showOnboarding}
          onDismissImpact={() => setShowImpact(false)}
          showImpact={showImpact}
          svgRef={svgRef}
        />

        <FleetPanel
          state={state}
          fieldDispatchMode={fieldDispatchMode}
          onToggleFieldMode={() => {
            soundFx.play('click')
            setFieldDispatchMode((v) => !v)
          }}
          onSelectVehicle={(id) => {
            soundFx.play('click')
            setState((prev) => ({
              ...prev,
              selectedVehicleId: id,
              onboardingStep: Math.max(prev.onboardingStep, 1),
            }))
          }}
          onStartDragVehicle={(vehicleId, clientX, clientY) => {
            setDragState({
              vehicleId,
              clientX,
              clientY,
              worldPos: null,
              validation: null,
            })
          }}
          onChangeDuration={(vehId: string, duration: ParkingDurationMin) => {
            soundFx.play('click')
            setState((prev) => setVehicleDuration(prev, vehId, duration))
          }}
          onRecallVehicle={(vehId) => {
            soundFx.play('click')
            setState((prev) => recallVehicle(prev, vehId))
          }}
          onDeploySelectedToBestSpot={handleDeploySelectedToBestSpot}
          onDispatchFieldAtBestPriority={handleDispatchFieldAtBestPriority}
          onApplySandbox={(cfg) => {
            const nextProgress = { ...progress, lastSandboxConfig: cfg }
            setProgress(nextProgress)
            void savePlayerProgress(nextProgress)
            switchScenario('sandbox_custom', cfg)
          }}
        />
      </div>

      {/* Floating Vehicle Drag Ghost */}
      {dragState && draggingVehicle && (
        <div
          className="fw-drag-ghost"
          style={{ left: dragState.clientX, top: dragState.clientY }}
        >
          <VehicleTopDownSprite
            archetype={draggingVehicle.spec.archetype}
            bodyColor={draggingVehicle.spec.bodyColor}
            accentColor={draggingVehicle.spec.accentColor}
            size={36}
          />
          <span>
            {draggingVehicle.spec.name} ({draggingVehicle.selectedDuration}m)
          </span>
        </div>
      )}

      {/* Mission Evaluation & Strategy Comparison Modal */}
      {showResultsModal && (
        <MissionResultsModal
          state={state}
          onClose={() => setShowResultsModal(false)}
          onRestart={handleRestart}
          onSwitchScenario={(id) => switchScenario(id)}
          onOpenUsMap={() => {
            setShowResultsModal(false)
            setShowUsMapModal(true)
          }}
        />
      )}

      {/* Interactive U.S. Campaign & Procedural Region Selector Modal */}
      {showUsMapModal && (
        <UsRegionSelectorModal
          currentScenarioId={state.scenario.id}
          currentLat={state.region.centerLat}
          currentLon={state.region.centerLon}
          progress={progress}
          onSelectLevel={(id) => switchScenario(id)}
          onGenerateCustomRegion={handleGenerateCustomRegion}
          onClose={() => setShowUsMapModal(false)}
        />
      )}
    </div>
  )
}
