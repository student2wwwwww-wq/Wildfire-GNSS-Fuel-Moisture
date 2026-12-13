// Right-side Fleet, Objectives, Cell/Telemetry Inspector, Sandbox & Activity Panel.
// Supports dragging vehicles onto the map, tapping to select, duration tuning, and recall.

import { useState } from 'react'
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Cpu,
  Flame,
  Radio,
  RotateCcw,
  Satellite,
  Sliders,
  Target,
  Undo2,
} from 'lucide-react'
import type {
  GameState,
  ParkingDurationMin,
  SandboxConfig,
  VehicleState,
} from '../models/types.ts'
import type { RegionalLiveFireSummary } from '../engine/firmsProjection.ts'
import { expectedEpochsForDuration } from '../engine/ObservationEngine.ts'
import { durationCost } from '../engine/VehicleEngine.ts'
import { VehicleTopDownSprite } from '../rendering/VehicleRenderer.tsx'
import {
  AttenuationSeriesChart,
  GnssSkyplotChart,
  NetworkTrajectoryChart,
} from './TelemetryCharts.tsx'

export type RailTabId = 'fleet' | 'telemetry' | 'feed'

interface FleetPanelProps {
  state: GameState
  activeTab?: RailTabId
  onChangeTab?: (tab: RailTabId) => void
  liveFireSummary?: RegionalLiveFireSummary | null
  availableGp?: number
  onOpenBriefing?: () => void
  onOpenTechLab?: () => void
  fieldDispatchMode: boolean
  onToggleFieldMode: () => void
  onSelectVehicle: (vehicleId: string) => void
  onStartDragVehicle: (vehicleId: string, clientX: number, clientY: number) => void
  onChangeDuration: (vehicleId: string, duration: ParkingDurationMin) => void
  onRecallVehicle: (vehicleId: string) => void
  onDeploySelectedToBestSpot: () => void
  onDispatchFieldAtBestPriority: () => void
  onApplySandbox: (cfg: SandboxConfig) => void
}

const DURATIONS: Array<{ min: ParkingDurationMin; tag: string; detail: string }> = [
  { min: 5, tag: '20 ep', detail: 'Fast scout' },
  { min: 10, tag: '40 ep', detail: 'Balanced' },
  { min: 20, tag: '80 ep', detail: 'High conf.' },
]

export function FleetPanel({
  state,
  activeTab,
  onChangeTab,
  liveFireSummary,
  availableGp = 0,
  onOpenBriefing,
  onOpenTechLab,
  fieldDispatchMode,
  onToggleFieldMode,
  onSelectVehicle,
  onStartDragVehicle,
  onChangeDuration,
  onRecallVehicle,
  onDeploySelectedToBestSpot,
  onDispatchFieldAtBestPriority,
  onApplySandbox,
}: FleetPanelProps) {
  const [internalTab, setInternalTab] = useState<RailTabId>('fleet')
  const tab = activeTab ?? internalTab
  const setTab = (next: RailTabId) => {
    setInternalTab(next)
    onChangeTab?.(next)
  }
  const [sandboxDraft, setSandboxDraft] = useState<SandboxConfig>(state.sandboxConfig)

  const selectedVehicle = state.vehicles.find((v) => v.id === state.selectedVehicleId) ?? state.vehicles[0]
  const inspectedCell =
    state.inspectedCellIndex !== null ? state.cells[state.inspectedCellIndex] : null
  const validSessionsCount = state.sessionsHistory.filter((s) => s.validEpochs > 0).length
  const obj = state.scenario.objectives

  const handleVehiclePointerDown = (e: React.PointerEvent, v: VehicleState) => {
    // Allow clicking buttons inside the card without triggering drag
    if ((e.target as Element).closest('button')) return
    onSelectVehicle(v.id)
    if (state.phase === 'active') {
      onStartDragVehicle(v.id, e.clientX, e.clientY)
    }
  }

  return (
    <aside className="fw-side-rail" aria-label="Mission operations panel">
      <div className="fw-rail-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'fleet'}
          className={`fw-rail-tab ${tab === 'fleet' ? 'active' : ''}`}
          onClick={() => setTab('fleet')}
        >
          Fleet & Mission
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'telemetry'}
          className={`fw-rail-tab ${tab === 'telemetry' ? 'active' : ''}`}
          onClick={() => setTab('telemetry')}
        >
          GNSS & Field
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'feed'}
          className={`fw-rail-tab ${tab === 'feed' ? 'active' : ''}`}
          onClick={() => setTab('feed')}
        >
          {state.scenario.mode === 'sandbox' ? 'Sandbox Lab' : `Log (${state.feed.length})`}
        </button>
      </div>

      <div className="fw-rail-body">
        {tab === 'fleet' && (
          <>
            {/* Compact Mission Objectives + Chapter Dossier Link */}
            <div className="fw-obj-box">
              <div className="fw-obj-header">
                <strong>
                  {state.scenario.narrative?.chapterLabel
                    ? state.scenario.narrative.chapterLabel.split('·')[0].trim()
                    : 'Mission Objectives'}
                </strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {onOpenTechLab && (
                    <button
                      type="button"
                      className="fw-mini-btn"
                      onClick={onOpenTechLab}
                      style={{ padding: '2px 7px', fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                      title="Open Campaign Research Grants & Field Tech Upgrades"
                    >
                      <Cpu size={11} />
                      Tech ({availableGp} GP)
                    </button>
                  )}
                  {onOpenBriefing && (
                    <button
                      type="button"
                      className="fw-mini-btn"
                      onClick={onOpenBriefing}
                      style={{ padding: '2px 7px', fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                      title="Open chapter field dispatch briefing"
                    >
                      <BookOpen size={11} />
                      Brief
                    </button>
                  )}
                  <span style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#123B32', fontWeight: 700 }}>
                    {state.score.totalScore}/100
                  </span>
                </div>
              </div>
              {state.scenario.recommendedSpecialtyTip && (
                <div style={{ fontSize: 10.8, color: '#2b5850', marginBottom: 6, lineHeight: 1.35 }}>
                  ★ {state.scenario.recommendedSpecialtyTip}
                </div>
              )}
              <div className="fw-obj-list">
                <div className={`fw-obj-row ${state.metrics.coveragePct >= obj.targetCoveragePct ? 'met' : ''}`}>
                  <span>
                    {state.metrics.coveragePct >= obj.targetCoveragePct ? (
                      <CheckCircle2 size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    ) : (
                      <Circle size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    )}
                    Regional coverage
                  </span>
                  <strong>
                    {state.metrics.coveragePct.toFixed(1)}% / {obj.targetCoveragePct}%
                  </strong>
                </div>
                <div className={`fw-obj-row ${state.metrics.meanUncertainty <= obj.maxMeanUncertainty ? 'met' : ''}`}>
                  <span>
                    {state.metrics.meanUncertainty <= obj.maxMeanUncertainty ? (
                      <CheckCircle2 size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    ) : (
                      <Circle size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    )}
                    Mean uncertainty σ
                  </span>
                  <strong>
                    {state.metrics.meanUncertainty.toFixed(2)} ≤ {obj.maxMeanUncertainty.toFixed(2)}
                  </strong>
                </div>
                <div className={`fw-obj-row ${state.metrics.trueAnomaliesConfirmed >= obj.minConfirmedAnomalies ? 'met' : ''}`}>
                  <span>
                    {state.metrics.trueAnomaliesConfirmed >= obj.minConfirmedAnomalies ? (
                      <CheckCircle2 size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    ) : (
                      <Circle size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    )}
                    Field-verified dry anomalies
                  </span>
                  <strong>
                    {state.metrics.trueAnomaliesConfirmed} / {obj.minConfirmedAnomalies}
                  </strong>
                </div>
                <div className={`fw-obj-row ${validSessionsCount >= obj.minVehicleDeployments ? 'met' : ''}`}>
                  <span>
                    {validSessionsCount >= obj.minVehicleDeployments ? (
                      <CheckCircle2 size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    ) : (
                      <Circle size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    )}
                    Completed GNSS sessions
                  </span>
                  <strong>
                    {validSessionsCount} / {obj.minVehicleDeployments}
                  </strong>
                </div>
              </div>

              {/* Secondary Tactical Directives (+1 GP each) */}
              {state.directives.length > 0 && (
                <div className="fw-directive-block">
                  <div className="fw-directive-head">
                    <span>Bonus Directives (+1 GP each)</span>
                    {state.synergyLinks.length > 0 && (
                      <span className="fw-synergy-pill">
                        ★ {state.synergyLinks.length} Synergy
                      </span>
                    )}
                  </div>
                  {state.directives.map((dir) => (
                    <div
                      key={dir.id}
                      className={`fw-directive-row ${dir.met ? 'met' : ''}`}
                      title={dir.detail}
                    >
                      <span>
                        {dir.met ? '● ' : '○ '}
                        {dir.title}
                      </span>
                      <strong>{dir.progressLabel}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Parking Duration Window (5 / 10 / 20 min at 15s epochs) */}
            {selectedVehicle && (
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 5,
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#42615c',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  <span>Observation Window · 15s Epochs</span>
                  <span>
                    Cost: {durationCost(selectedVehicle.spec.deploymentCost, selectedVehicle.selectedDuration, state.activeUpgrades)} cr
                  </span>
                </div>
                <div className="fw-duration-row">
                  {DURATIONS.map((d) => (
                    <button
                      key={d.min}
                      type="button"
                      className={`fw-dur-btn ${selectedVehicle.selectedDuration === d.min ? 'active' : ''}`}
                      onClick={() => onChangeDuration(selectedVehicle.id, d.min)}
                    >
                      <strong>{d.min} min</strong>
                      <small>
                        {d.tag} · {d.detail}
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Volunteer Fleet List (Draggable & Tap-to-Select) */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 750,
                    color: '#42615c',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  Volunteer Fleet · Drag onto map or tap pin
                </span>
                <button
                  type="button"
                  className="fw-mini-btn primary"
                  disabled={state.phase !== 'active' || !selectedVehicle || selectedVehicle.spec.capability === 'UNSUPPORTED'}
                  onClick={onDeploySelectedToBestSpot}
                  title="Smart-dispatch selected vehicle to highest-value blind-spot lot"
                >
                  Quick Park
                </button>
              </div>

              <div className="fw-fleet-list">
                {state.vehicles.map((v) => {
                  const isSel = v.id === state.selectedVehicleId
                  const cost = durationCost(v.spec.deploymentCost, v.selectedDuration, state.activeUpgrades)
                  const capClass =
                    v.spec.capability === 'RAW_OBSERVABLES'
                      ? 'fw-cap-raw'
                      : v.spec.capability === 'PVT_ONLY'
                        ? 'fw-cap-pvt'
                        : 'fw-cap-unsup'
                  const capLabel =
                    v.spec.capability === 'RAW_OBSERVABLES'
                      ? 'RAW'
                      : v.spec.capability === 'PVT_ONLY'
                        ? 'PVT_ONLY'
                        : 'UNSUPPORTED'

                  return (
                    <div
                      key={v.id}
                      className={`fw-vehicle-card ${isSel ? 'selected' : ''} ${v.spec.capability === 'UNSUPPORTED' ? 'unsupported' : ''}`}
                      onPointerDown={(e) => handleVehiclePointerDown(e, v)}
                      onClick={() => onSelectVehicle(v.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelectVehicle(v.id)
                        }
                      }}
                      aria-label={`${v.spec.name}, ${v.spec.capability}, ${v.status}`}
                    >
                      <div className="fw-veh-top">
                        <VehicleTopDownSprite
                          archetype={v.spec.archetype}
                          bodyColor={v.spec.bodyColor}
                          accentColor={v.spec.accentColor}
                          size={44}
                        />
                        <div className="fw-veh-info">
                          <div className="fw-veh-name">
                            <span>
                              {v.spec.code} · {v.spec.name}
                            </span>
                            <span className={`fw-cap-badge ${capClass}`}>{capLabel}</span>
                          </div>
                          <div className="fw-veh-meta">
                            <span style={{ fontWeight: 700, color: '#123B32' }}>
                              ★ {v.spec.specialtyLabel}
                            </span>
                            <strong>{cost > 0 ? `${cost} cr` : 'Locked'}</strong>
                          </div>
                          <div className="fw-affinity-row" title={v.spec.specialtyBonusSummary}>
                            <span>Cov <b>{v.spec.dataAffinities.coverage}</b></span>
                            <span>Moist <b>{v.spec.dataAffinities.moisture}</b></span>
                            <span>Sat <b>{v.spec.dataAffinities.satellites}</b></span>
                            <span>Δσ <b>{v.spec.dataAffinities.uncertainty}</b></span>
                            <span>{v.spec.canAccessRoughTrailhead ? '4×4' : 'Paved'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="fw-veh-actions">
                        <span style={{ color: '#2e514b', fontWeight: 600 }}>
                          {v.status === 'available' && 'Ready at Hub'}
                          {v.status === 'traveling' && `Driving (${Math.max(1, Math.round(v.travelRemainingMin))}m)`}
                          {v.status === 'sampling' &&
                            v.activeSession &&
                            `Sampling ${v.activeSession.validEpochs}/${expectedEpochsForDuration(v.activeSession.durationMin)} ep`}
                          {v.status === 'completed' && `Done (+${v.totalNewAreaKm2} km²)`}
                        </span>

                        {v.status !== 'available' && (
                          <button
                            type="button"
                            className="fw-mini-btn"
                            onClick={(e) => {
                              e.stopPropagation()
                              onRecallVehicle(v.id)
                            }}
                          >
                            <Undo2 size={11} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                            Recall
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Field Verification Dispatch Box */}
            <div className="fw-field-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 12.5, color: '#7C2D12' }}>
                  <Target size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                  Virtual Field Verification Teams
                </strong>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#9A3412' }}>
                  {state.fieldTeamsRemaining} / {state.fieldTeamsTotal} left
                </span>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: 11.5, color: '#5A3A2C', lineHeight: 1.4 }}>
                {state.metrics.priorityCellsCount > 0
                  ? `${state.metrics.priorityCellsCount} high-priority vegetation cells flagged. Dispatch a field crew to verify ground-truth moisture.`
                  : 'Deploy RAW_OBSERVABLES vehicles into unmonitored blind spots to surface priority field-inspection locations.'}
              </p>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={`fw-field-btn ${fieldDispatchMode ? 'active' : ''}`}
                  disabled={state.fieldTeamsRemaining <= 0 || state.phase !== 'active'}
                  onClick={onToggleFieldMode}
                >
                  <Target size={14} />
                  {fieldDispatchMode ? 'Cancel Map Pick' : 'Pick Cell on Map'}
                </button>
                <button
                  type="button"
                  className="fw-field-btn"
                  style={{ background: '#123B32', color: '#F6F3EB' }}
                  disabled={
                    state.fieldTeamsRemaining <= 0 ||
                    state.phase !== 'active' ||
                    state.metrics.priorityCellsCount === 0
                  }
                  onClick={onDispatchFieldAtBestPriority}
                  title="Dispatch a field verification team directly to the highest-priority flagged cell"
                >
                  Verify Top Site
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'telemetry' && (
          <>
            {/* Live Orbital Constellation Window & Diurnal Fuel-Drying Evolution */}
            <div className="fw-inspector-card" style={{ background: '#f2f7f5', borderColor: '#c7ddd5' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ fontSize: 12, color: '#123B32' }}>
                  <Satellite size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                  {state.constellation.label}
                </strong>
                <span className={`fw-sky-badge ${state.constellation.phase}`}>
                  PDOP {state.constellation.pdop.toFixed(2)}
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#2b5850', marginTop: 4, lineHeight: 1.4 }}>
                {state.constellation.tacticalNote} (<b>{state.constellation.nextPhaseLabel}</b>)
              </div>
              <div className="fw-kv-grid" style={{ marginTop: 7 }}>
                <div className="fw-kv">
                  <span>Diurnal VPD Drift</span>
                  <strong>−{state.metrics.meanDiurnalDriftPct.toFixed(1)}%</strong>
                </div>
                <div className="fw-kv">
                  <span>Stale / Synergy</span>
                  <strong>
                    {state.metrics.staleObservedCells} stale · {state.metrics.activeSynergyLinks} links
                  </strong>
                </div>
              </div>
            </div>

            {/* Selected Vehicle GNSS Telemetry & Attenuation Equation */}
            {selectedVehicle && (
              <div className="fw-inspector-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <strong>
                    <Satellite size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                    {selectedVehicle.spec.name}
                  </strong>
                  <span style={{ fontSize: 10.5, fontFamily: 'ui-monospace, monospace', color: '#123B32' }}>
                    {selectedVehicle.spec.capability}
                  </span>
                </div>
                <p style={{ margin: '5px 0', fontSize: 11.5, color: '#47615c' }}>
                  <strong>Specialty ({selectedVehicle.spec.specialtyLabel}):</strong>{' '}
                  {selectedVehicle.spec.specialtyBonusSummary}
                </p>
                <p style={{ margin: '0 0 6px', fontSize: 11, color: '#5b726d' }}>
                  {selectedVehicle.spec.capabilityNote}
                </p>
                <div
                  style={{
                    background: '#f2f6f2',
                    borderRadius: 7,
                    padding: '6px 8px',
                    fontFamily: 'ui-monospace, monospace',
                    fontSize: 11,
                    color: '#123B32',
                  }}
                >
                  A_corr = (C/N0_ref − C/N0_test) − b0 − b_frame(az,el)
                </div>

                {(() => {
                  const sess = selectedVehicle.activeSession ?? selectedVehicle.history.at(-1)
                  if (!sess) {
                    return (
                      <div className="fw-kv-grid">
                        <div className="fw-kv">
                          <span>Antenna (Sim Assumption)</span>
                          <strong style={{ fontSize: 11 }}>{selectedVehicle.spec.simulatedAntennaConfig}</strong>
                        </div>
                        <div className="fw-kv">
                          <span>Valid Epochs</span>
                          <strong>0</strong>
                        </div>
                      </div>
                    )
                  }
                  return (
                    <>
                      <div className="fw-kv-grid">
                        <div className="fw-kv">
                          <span>Valid / Attempted</span>
                          <strong>
                            {sess.validEpochs} / {sess.attemptedEpochs}
                          </strong>
                        </div>
                        <div className="fw-kv">
                          <span>Mean Satellites</span>
                          <strong>{sess.meanSatellites} SV</strong>
                        </div>
                        <div className="fw-kv">
                          <span>A_raw / A_corrected</span>
                          <strong>
                            {sess.meanARawDb !== null ? `${sess.meanARawDb.toFixed(2)} → ${sess.meanACorrectedDb?.toFixed(2)} dB` : '—'}
                          </strong>
                        </div>
                        <div className="fw-kv">
                          <span>Calib. b0 / b_frame</span>
                          <strong>
                            {sess.meanB0Db.toFixed(2)} / {sess.meanBFrameDb.toFixed(2)} dB
                          </strong>
                        </div>
                      </div>
                      {Object.keys(sess.rejectBreakdown).length > 0 && (
                        <div style={{ marginTop: 8, fontSize: 11, color: '#92400E', background: '#FEF3C7', padding: '5px 8px', borderRadius: 6 }}>
                          <strong>QC Rejections:</strong>{' '}
                          {Object.entries(sess.rejectBreakdown)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(' · ')}
                        </div>
                      )}
                      {sess.samples.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 9 }}>
                          <GnssSkyplotChart
                            samples={sess.samples}
                            minElevationMaskDeg={selectedVehicle.spec.minElevationMaskDeg}
                            vehicleName={selectedVehicle.spec.name}
                          />
                          <AttenuationSeriesChart samples={sess.samples} />
                        </div>
                      )}
                    </>
                  )
                })()}
              </div>
            )}

            {/* Live Network Coverage & Uncertainty Convergence Curve */}
            <NetworkTrajectoryChart
              history={state.metricsHistory}
              targetCoveragePct={state.scenario.objectives.targetCoveragePct}
              compact
            />

            {/* Live NASA FIRMS Situational Context Summary */}
            {liveFireSummary && (
              <div className="fw-inspector-card" style={{ background: '#fff9f7', borderColor: '#f3cfc1' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ color: '#991B1B', fontSize: 12 }}>
                    <Flame size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                    Live NASA FIRMS Context
                  </strong>
                  <span className="fw-prov-pill live">LIVE CONTEXT</span>
                </div>
                <p style={{ margin: '5px 0 0', fontSize: 11, color: '#4f3a33', lineHeight: 1.45 }}>
                  {liveFireSummary.isLive ? (
                    <>
                      <strong>{liveFireSummary.inRegionFirmsCount}</strong> VIIRS 24h hotspot(s)
                      {liveFireSummary.inRegionCalfireCount > 0 && (
                        <> + <strong>{liveFireSummary.inRegionCalfireCount}</strong> active CAL FIRE</>
                      )}{' '}
                      in viewport · <strong>{liveFireSummary.nearby100KmCount}</strong> active within 100 km
                      {liveFireSummary.nearestHotspot && (
                        <>
                          {' '}
                          (nearest {liveFireSummary.nearestHotspot.distanceKm} km {liveFireSummary.nearestHotspot.bearing})
                        </>
                      )}
                      . Switch to the <strong>Fire Context</strong> map layer to inspect markers. Context only — not an ignition forecast.
                    </>
                  ) : (
                    'Offline mode active — running with deterministic simulated context corridors.'
                  )}
                </p>
              </div>
            )}

            {/* Inspected Grid Cell Scientific Readout */}
            <div className="fw-inspector-card">
              <strong>
                <Radio size={14} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                {inspectedCell
                  ? `Cell (${inspectedCell.col + 1}, ${inspectedCell.row + 1}) · ${inspectedCell.landCover.replace('_', ' ')}`
                  : 'Tap any map cell to inspect'}
              </strong>
              {inspectedCell ? (
                <div className="fw-kv-grid">
                  <div className="fw-kv">
                    <span>Estimated Moisture</span>
                    <strong>
                      {inspectedCell.estimatedMoisturePct !== null
                        ? `${inspectedCell.estimatedMoisturePct.toFixed(1)}% (sim)`
                        : 'UNKNOWN'}
                    </strong>
                  </div>
                  <div className="fw-kv">
                    <span>Uncertainty σ</span>
                    <strong>{inspectedCell.uncertainty.toFixed(2)}</strong>
                  </div>
                  <div className="fw-kv">
                    <span>Freshness / Sky View</span>
                    <strong>
                      {Math.round(inspectedCell.freshness * 100)}% / {Math.round(inspectedCell.satelliteVisibility * 100)}%
                    </strong>
                  </div>
                  <div className="fw-kv">
                    <span>Vehicle Share</span>
                    <strong>{Math.round(inspectedCell.vehicleContribution * 100)}%</strong>
                  </div>
                  <div className="fw-kv">
                    <span>Elevation / Coords</span>
                    <strong>
                      {inspectedCell.elevationM}m · {inspectedCell.lat.toFixed(3)}°N
                    </strong>
                  </div>
                  <div className="fw-kv">
                    <span>Diurnal VPD Rate</span>
                    <strong>−{(inspectedCell.dryingRatePctPerMin * 60).toFixed(1)}%/hr (sim)</strong>
                  </div>
                  <div className="fw-kv">
                    <span>Field Verification</span>
                    <strong>
                      {inspectedCell.inspected
                        ? `${inspectedCell.trueMoisturePct.toFixed(1)}% (${inspectedCell.inspectionConfirmedAnomaly ? 'Dry Confirmed' : 'Normal'})`
                        : inspectedCell.priorityScore >= 0.46
                          ? 'Recommended'
                          : 'Not sampled'}
                    </strong>
                  </div>
                </div>
              ) : (
                <p style={{ margin: '5px 0 0', fontSize: 11.5, color: '#4b6561' }}>
                  Click any terrain grid cell on the map to inspect its posterior uncertainty, freshness, satellite visibility, and field-inspection status.
                </p>
              )}
            </div>

            {/* Scientific Assumptions Box */}
            <div className="fw-inspector-card" style={{ background: '#f5f8f5' }}>
              <strong style={{ fontSize: 11.5, color: '#123B32' }}>Simulation Model Transparency</strong>
              <p style={{ margin: '4px 0 0', fontSize: 11, color: '#455e59', lineHeight: 1.45 }}>
                Spatial estimates use an isotropic Gaussian covariance kernel with precision scaling as √(valid epochs) and diminishing returns for overlapping visits. Any moisture-to-attenuation mapping here is a synthetic scenario assumption — not a validated real-world LFMC calibration.
              </p>
            </div>
          </>
        )}

        {tab === 'feed' && state.scenario.mode === 'sandbox' && (
          <div className="fw-inspector-card">
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <Sliders size={14} /> Sandbox Laboratory Controls
            </strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 12 }}>
              <label>
                Deterministic Seed
                <div style={{ display: 'flex', gap: 5, marginTop: 3 }}>
                  <input
                    type="number"
                    className="form-control form-control-sm"
                    value={sandboxDraft.seed}
                    onChange={(e) =>
                      setSandboxDraft({ ...sandboxDraft, seed: Number(e.target.value) || 202604 })
                    }
                  />
                  <button
                    type="button"
                    className="fw-mini-btn"
                    onClick={() =>
                      setSandboxDraft({
                        ...sandboxDraft,
                        seed: Math.floor(100000 + Math.random() * 899999),
                      })
                    }
                  >
                    Random
                  </button>
                </div>
              </label>

              <label>
                Fleet Size: <strong>{sandboxDraft.vehicleCount} vehicles</strong>
                <input
                  type="range"
                  min={2}
                  max={12}
                  step={1}
                  value={sandboxDraft.vehicleCount}
                  onChange={(e) =>
                    setSandboxDraft({ ...sandboxDraft, vehicleCount: Number(e.target.value) })
                  }
                  style={{ width: '100%' }}
                />
              </label>

              <label>
                Default Window: <strong>{sandboxDraft.defaultDuration} min</strong>
                <select
                  className="form-select form-select-sm mt-1"
                  value={sandboxDraft.defaultDuration}
                  onChange={(e) =>
                    setSandboxDraft({
                      ...sandboxDraft,
                      defaultDuration: Number(e.target.value) as ParkingDurationMin,
                    })
                  }
                >
                  <option value={5}>5 minutes (20 epochs)</option>
                  <option value={10}>10 minutes (40 epochs)</option>
                  <option value={20}>20 minutes (80 epochs)</option>
                </select>
              </label>

              <label>
                Vegetation Stress Pattern
                <select
                  className="form-select form-select-sm mt-1"
                  value={sandboxDraft.vegetationPattern}
                  onChange={(e) =>
                    setSandboxDraft({
                      ...sandboxDraft,
                      vegetationPattern: e.target.value as SandboxConfig['vegetationPattern'],
                    })
                  }
                >
                  <option value="chaparral_gradient">Santa Barbara Chaparral Gradient</option>
                  <option value="coastal_dry_pockets">Coastal Foothill Dry Pockets</option>
                  <option value="ridge_stress">High Santa Ynez Ridge Stress</option>
                </select>
              </label>

              <label>
                Receiver Quality Scale: <strong>{Math.round(sandboxDraft.receiverQualityScale * 100)}%</strong>
                <input
                  type="range"
                  min={0.6}
                  max={1.15}
                  step={0.05}
                  value={sandboxDraft.receiverQualityScale}
                  onChange={(e) =>
                    setSandboxDraft({
                      ...sandboxDraft,
                      receiverQualityScale: Number(e.target.value),
                    })
                  }
                  style={{ width: '100%' }}
                />
              </label>

              <label>
                Signal Noise Scale: <strong>{sandboxDraft.noiseScale.toFixed(2)}×</strong>
                <input
                  type="range"
                  min={0.4}
                  max={2.0}
                  step={0.1}
                  value={sandboxDraft.noiseScale}
                  onChange={(e) =>
                    setSandboxDraft({ ...sandboxDraft, noiseScale: Number(e.target.value) })
                  }
                  style={{ width: '100%' }}
                />
              </label>

              <label>
                Satellite Availability: <strong>{Math.round(sandboxDraft.satelliteAvailabilityScale * 100)}%</strong>
                <input
                  type="range"
                  min={0.65}
                  max={1.15}
                  step={0.05}
                  value={sandboxDraft.satelliteAvailabilityScale}
                  onChange={(e) =>
                    setSandboxDraft({
                      ...sandboxDraft,
                      satelliteAvailabilityScale: Number(e.target.value),
                    })
                  }
                  style={{ width: '100%' }}
                />
              </label>

              <button
                type="button"
                className="fw-field-btn"
                style={{ background: '#123B32', color: '#F6F3EB' }}
                onClick={() => onApplySandbox(sandboxDraft)}
              >
                <RotateCcw size={14} /> Apply Parameters & Replay Seed
              </button>
            </div>
          </div>
        )}

        {tab === 'feed' && state.scenario.mode !== 'sandbox' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {state.feed.map((item) => (
              <div key={item.id} className={`fw-feed-item ${item.tone}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                  <strong>{item.title}</strong>
                  <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 10, color: '#64748b' }}>
                    T+{Math.round(item.simMinute)}m
                  </span>
                </div>
                <div style={{ color: '#455a57', lineHeight: 1.35 }}>{item.detail}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
