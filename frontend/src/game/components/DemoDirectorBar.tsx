// Interactive Guided Judge & Presentation Demo Director Bar.
// Non-blocking overlay that runs real SimulationEngine actions across customizable
// demo tracks — letting judges or presenters experience the entire scientific loop
// without fabricating any telemetry or blocking free exploration.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import {
  DEMO_TRACKS,
  type DemoStepSpec,
  type DemoTrackId,
  type ProvenanceTag,
} from '../engine/demoFlow.ts'

interface DemoDirectorBarProps {
  trackId: DemoTrackId
  enabledStepIds: string[]
  activeStepIndex: number
  autoPlay: boolean
  lastActionSummary: string | null
  onSelectTrack: (trackId: DemoTrackId) => void
  onToggleStepEnabled: (stepId: string) => void
  onJumpToStep: (index: number) => void
  onRunStepAction: (step: DemoStepSpec) => void
  onToggleAutoPlay: () => void
  onClose: () => void
}

function provenanceClass(tag: ProvenanceTag): string {
  switch (tag) {
    case 'SIMULATED DATA':
      return 'sim'
    case 'MODEL ESTIMATES':
      return 'model'
    case 'LIVE WILDFIRE CONTEXT':
      return 'live'
    case 'REAL HISTORICAL DATA':
      return 'real'
    case 'PLANNED HARDWARE':
      return 'hw'
  }
}

export function DemoDirectorBar({
  trackId,
  enabledStepIds,
  activeStepIndex,
  autoPlay,
  lastActionSummary,
  onSelectTrack,
  onToggleStepEnabled,
  onJumpToStep,
  onRunStepAction,
  onToggleAutoPlay,
  onClose,
}: DemoDirectorBarProps) {
  const [showCustomize, setShowCustomize] = useState(false)

  const track = DEMO_TRACKS.find((t) => t.id === trackId) ?? DEMO_TRACKS[0]
  const activeSteps = track.steps.filter((s) => enabledStepIds.includes(s.id))
  const safeSteps = activeSteps.length > 0 ? activeSteps : track.steps
  const safeIdx = Math.max(0, Math.min(safeSteps.length - 1, activeStepIndex))
  const step = safeSteps[safeIdx]

  return (
    <section className="fw-demo-bar" aria-label="Interactive guided judge demo director">
      <div className="fw-demo-top">
        <div className="fw-demo-tracks" role="group" aria-label="Demo track presets">
          <span className="fw-demo-brand">
            <Sparkles size={13} color="#FF703D" />
            JUDGE DEMO
          </span>
          {DEMO_TRACKS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`fw-demo-track-pill ${t.id === trackId ? 'active' : ''}`}
              onClick={() => onSelectTrack(t.id)}
              title={t.subtitle}
            >
              {t.name}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`fw-demo-ctrl-btn ${showCustomize ? 'active' : ''}`}
            onClick={() => setShowCustomize((v) => !v)}
            title="Toggle which chapters are included in your custom demo sequence"
          >
            <SlidersHorizontal size={12} />
            <span>Customize ({safeSteps.length}/{track.steps.length})</span>
          </button>

          <button
            type="button"
            className={`fw-demo-ctrl-btn ${autoPlay ? 'playing' : ''}`}
            onClick={onToggleAutoPlay}
            title={autoPlay ? 'Pause automatic walkthrough' : 'Auto-advance steps with real engine actions'}
          >
            {autoPlay ? <Pause size={12} /> : <Play size={12} />}
            <span>{autoPlay ? 'Pause Auto' : 'Auto-Play'}</span>
          </button>

          <button
            type="button"
            className="fw-demo-ctrl-btn"
            aria-label="Close guided demo"
            onClick={onClose}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Optional Customizer Strip: Toggle any step in/out */}
      {showCustomize && (
        <div className="fw-demo-customizer">
          <span style={{ fontSize: 10.5, fontWeight: 700, color: '#9ec0b7', textTransform: 'uppercase' }}>
            Include steps:
          </span>
          {track.steps.map((s) => {
            const checked = enabledStepIds.includes(s.id)
            return (
              <label key={s.id} className={`fw-demo-check-chip ${checked ? 'checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleStepEnabled(s.id)}
                />
                <span>{s.shortLabel}</span>
              </label>
            )
          })}
        </div>
      )}

      {/* Main Active Step Narration + Real Action Trigger */}
      <div className="fw-demo-body">
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', marginBottom: 3 }}>
            <span className={`fw-prov-pill ${provenanceClass(step.provenance)}`}>
              {step.provenance}
            </span>
            <strong style={{ fontSize: 13, color: '#fff' }}>{step.title}</strong>
            <span style={{ fontSize: 10.5, fontFamily: 'ui-monospace, monospace', color: '#8ee5b6' }}>
              Step {safeIdx + 1}/{safeSteps.length}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 11.8, color: '#d5e6e1', lineHeight: 1.4 }}>
            {step.narration}
          </p>
          {lastActionSummary && (
            <div style={{ marginTop: 4, fontSize: 11, color: '#8ee5b6', fontFamily: 'ui-monospace, monospace' }}>
              ▸ {lastActionSummary}
            </div>
          )}
        </div>

        <div className="fw-demo-actions">
          <button
            type="button"
            className="fw-demo-run-btn"
            onClick={() => onRunStepAction(step)}
          >
            <Zap size={13} />
            {step.actionLabel}
          </button>

          {step.showRealDataLink && (
            <Link to="/analysis" className="fw-demo-ctrl-btn" style={{ textDecoration: 'none' }}>
              Open Real NMRI–LFMC →
            </Link>
          )}

          <div style={{ display: 'inline-flex', gap: 4 }}>
            <button
              type="button"
              className="fw-demo-ctrl-btn"
              disabled={safeIdx <= 0}
              onClick={() => onJumpToStep(safeIdx - 1)}
              aria-label="Previous demo step"
            >
              <ChevronLeft size={14} />
              Prev
            </button>
            <button
              type="button"
              className="fw-demo-ctrl-btn"
              disabled={safeIdx >= safeSteps.length - 1}
              onClick={() => onJumpToStep(safeIdx + 1)}
              aria-label="Next demo step"
            >
              Next
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Step Progress Dots */}
      <div className="fw-demo-steps-row" role="tablist" aria-label="Demo chapters">
        {safeSteps.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={idx === safeIdx}
            className={`fw-demo-step-pill ${idx === safeIdx ? 'active' : idx < safeIdx ? 'done' : ''}`}
            onClick={() => onJumpToStep(idx)}
          >
            {idx + 1}. {s.shortLabel}
          </button>
        ))}
      </div>
    </section>
  )
}
