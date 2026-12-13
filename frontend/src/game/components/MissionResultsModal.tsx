// Mission Results, Reproducible 3-Strategy Comparison (Fixed vs Random vs Player),
// Transparent 7-Dimension Score Breakdown, and Achievements Modal.

import { Link } from 'react-router-dom'
import { Award, BarChart3, CheckCircle2, Circle, Cpu, RotateCcw, Sparkles, Trophy, X } from 'lucide-react'
import type { GameState, ScenarioId } from '../models/types.ts'
import { ACHIEVEMENTS } from '../engine/ScoringEngine.ts'
import { computeScenarioGrantPoints } from '../storage/progressStore.ts'

import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'
import { NetworkTrajectoryChart } from './TelemetryCharts.tsx'

interface MissionResultsModalProps {
  state: GameState
  availableGp?: number
  onClose: () => void
  onRestart: () => void
  onSwitchScenario: (id: ScenarioId) => void
  onOpenUsMap: () => void
  onOpenTechLab?: () => void
}

export function MissionResultsModal({
  state,
  availableGp = 0,
  onClose,
  onRestart,
  onSwitchScenario,
  onOpenUsMap,
  onOpenTechLab,
}: MissionResultsModalProps) {
  const { score, baselineComparison, phase, endReason } = state
  const directivesMetCount = state.directives.filter((d) => d.met).length
  const earnedRunGp = computeScenarioGrantPoints(
    phase === 'won',
    score.rating,
    Boolean(baselineComparison?.playerBeatsRandom),
    directivesMetCount,
    state.scenario.mode === 'sandbox',
  )
  const currentLvlIdx = CAMPAIGN_LEVELS.findIndex((l) => l.id === state.scenario.id)
  const nextLevel =
    currentLvlIdx >= 0 && currentLvlIdx < CAMPAIGN_LEVELS.length - 1
      ? CAMPAIGN_LEVELS[currentLvlIdx + 1]
      : null

  const scoreDims = [
    { label: 'Monitoring Coverage (24%)', value: score.coverageScore },
    { label: 'Uncertainty Reduction (22%)', value: score.uncertaintyReductionScore },
    { label: 'Field Sampling Value (18%)', value: score.fieldSamplingScore },
    { label: 'Synthetic Field Accuracy (12%)', value: score.reconstructionAccuracyScore },
    { label: 'Valid QC Efficiency (10%)', value: score.observationEfficiencyScore },
    { label: 'Observation Freshness (8%)', value: score.freshnessScore },
    { label: 'Spatial Redundancy Balance (6%)', value: score.redundancyBalanceScore },
  ]

  return (
    <div className="fw-modal-backdrop" role="dialog" aria-modal="true" aria-label="Mission evaluation and strategy comparison">
      <div className="fw-modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            <div className="fw-rating-badge">{score.rating === 'Incomplete' ? '—' : score.rating}</div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 750, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#427465' }}>
                {phase === 'won'
                  ? 'Mission Accomplished'
                  : phase === 'lost'
                    ? 'Observation Window Ended'
                    : 'Live Strategy Comparison'}{' '}
                · Seed #{state.seed}
              </div>
              <h2 style={{ margin: '2px 0 4px', fontSize: 22, fontWeight: 780 }}>
                {state.scenario.title} — {score.totalScore} / 100
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: '#475e5a' }}>
                {endReason || 'Real-time evaluation comparing your directed parking strategy against fixed stations and random volunteer parking.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            style={{ background: 'none', border: 0, cursor: 'pointer', color: '#475e5a', padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Campaign Chapter Debrief Narrative */}
        {state.scenario.narrative && phase !== 'active' && (
          <div
            style={{
              marginTop: 12,
              padding: '10px 13px',
              borderRadius: 11,
              background: phase === 'won' ? '#edf6f0' : '#fff7f2',
              border: `1px solid ${phase === 'won' ? '#86cb9f' : '#f7b698'}`,
              fontSize: 12.5,
              color: '#1e3a36',
              lineHeight: 1.5,
            }}
          >
            <strong style={{ color: phase === 'won' ? '#123B32' : '#9A3412', display: 'block', marginBottom: 2 }}>
              {state.scenario.narrative.chapterLabel} · Field Debrief
            </strong>
            {phase === 'won' ? state.scenario.narrative.debriefWin : state.scenario.narrative.debriefLoss}
          </div>
        )}

        {/* Coverage & Uncertainty Trajectory */}
        {state.metricsHistory.length > 1 && (
          <section style={{ marginTop: 14 }}>
            <NetworkTrajectoryChart
              history={state.metricsHistory}
              targetCoveragePct={state.scenario.objectives.targetCoveragePct}
            />
          </section>
        )}

        {/* Reproducible Head-to-Head Comparison */}
        {baselineComparison && (
          <section style={{ marginTop: 18 }}>
            <h3 style={{ fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#123B32', marginBottom: 8 }}>
              <BarChart3 size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Reproducible Benchmark (Same Seed #{baselineComparison.seed}, Budget {baselineComparison.budgetUsed} cr)
            </h3>
            <table className="fw-compare-table">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Coverage</th>
                  <th>
                    Mean <i style={{ textTransform: 'none', fontStyle: 'normal' }}>σ</i>
                  </th>
                  <th>Field RMSE</th>
                  <th>Verified</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {baselineComparison.rows.map((row) => (
                  <tr key={row.strategy} className={row.strategy === 'player_network' ? 'highlight' : ''}>
                    <td>{row.label}</td>
                    <td>{row.coveragePct.toFixed(1)}%</td>
                    <td>{row.meanUncertainty.toFixed(2)}</td>
                    <td>{row.reconstructionRmse.toFixed(1)}%</td>
                    <td>{row.anomaliesDetected}</td>
                    <td>{row.totalScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div
              style={{
                marginTop: 8,
                padding: '8px 11px',
                borderRadius: 9,
                background: baselineComparison.playerBeatsRandom ? '#DCFCE7' : '#FEF3C7',
                color: baselineComparison.playerBeatsRandom ? '#166534' : '#92400E',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <Sparkles size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              {baselineComparison.summary}
            </div>
          </section>
        )}

        {/* Tactical Bonus Directives & Research Grant Stipend Summary */}
        <section style={{ marginTop: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 7 }}>
            <h3 style={{ fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#123B32', margin: 0 }}>
              <Cpu size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Tactical Directives ({directivesMetCount}/{state.directives.length}) · Run Stipend: {earnedRunGp} GP
            </h3>
            {onOpenTechLab && (
              <button
                type="button"
                className="fw-mini-btn primary"
                onClick={onOpenTechLab}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Cpu size={12} />
                Field Tech Lab ({availableGp} GP)
              </button>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 7 }}>
            {state.directives.map((dir) => (
              <div
                key={dir.id}
                style={{
                  background: dir.met ? '#effaf3' : '#f7f8f5',
                  border: `1px solid ${dir.met ? '#4CAF78' : '#d7e0d8'}`,
                  borderRadius: 9,
                  padding: '7px 10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 750, color: '#123B32' }}>
                  <span>
                    {dir.met ? (
                      <CheckCircle2 size={12} style={{ marginRight: 4, verticalAlign: '-1px', color: '#16a34a' }} />
                    ) : (
                      <Circle size={12} style={{ marginRight: 4, verticalAlign: '-1px', color: '#64748b' }} />
                    )}
                    {dir.title}
                  </span>
                  <span style={{ fontSize: 10.5, color: dir.met ? '#15803d' : '#58706b' }}>
                    +{dir.rewardGp} GP · {dir.progressLabel}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: '#4d645f', marginTop: 2, lineHeight: 1.35 }}>
                  {dir.detail}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Transparent 7-Dimension Score Breakdown */}
        <section style={{ marginTop: 13 }}>
          <h3 style={{ fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#123B32', marginBottom: 8 }}>
            <Trophy size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Transparent Score Breakdown
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            {scoreDims.map((d) => (
              <div
                key={d.label}
                style={{
                  background: '#fff',
                  border: '1px solid #d7e0d8',
                  borderRadius: 9,
                  padding: '7px 10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 4 }}>
                  <span>{d.label}</span>
                  <strong>{d.value}</strong>
                </div>
                <div style={{ height: 6, background: '#e8efe9', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${d.value}%`,
                      height: '100%',
                      background: d.value >= 75 ? '#123B32' : d.value >= 50 ? '#4CAF78' : '#FF703D',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Achievements */}
        <section style={{ marginTop: 13 }}>
          <h3 style={{ fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#123B32', marginBottom: 8 }}>
            <Award size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Achievements ({state.unlockedAchievements.length} / {ACHIEVEMENTS.length})
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 7 }}>
            {ACHIEVEMENTS.map((ach) => {
              const earned = state.unlockedAchievements.includes(ach.id)
              return (
                <div
                  key={ach.id}
                  style={{
                    background: earned ? '#effaf3' : '#f4f4ef',
                    border: `1px solid ${earned ? '#4CAF78' : '#d8ded7'}`,
                    borderRadius: 9,
                    padding: '7px 9px',
                    opacity: earned ? 1 : 0.65,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: earned ? '#123B32' : '#5b6c68' }}>
                    {earned && <CheckCircle2 size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />}
                    {ach.title}
                  </div>
                  <div style={{ fontSize: 11, color: '#526562', marginTop: 2 }}>{ach.description}</div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 14, paddingTop: 12, borderTop: '1px solid #d5ded7' }}>
          <Link to="/analysis" style={{ fontSize: 12.5, fontWeight: 700, color: '#123B32', textDecoration: 'none' }}>
            Explore Real Historical NMRI–LFMC Evidence →
          </Link>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {phase === 'active' && (
              <button type="button" className="fw-mini-btn" style={{ padding: '7px 14px', fontSize: 12.5 }} onClick={onClose}>
                Continue Playing
              </button>
            )}
            <button type="button" className="fw-mini-btn" style={{ padding: '7px 14px', fontSize: 12.5 }} onClick={onRestart}>
              <RotateCcw size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              Replay
            </button>
            {nextLevel && (
              <button
                type="button"
                className="fw-mini-btn primary"
                style={{ padding: '7px 14px', fontSize: 12.5 }}
                onClick={() => onSwitchScenario(nextLevel.id)}
              >
                Next: Level {nextLevel.levelNumber} ({nextLevel.stateCode}) →
              </button>
            )}
            <button
              type="button"
              className="fw-mini-btn"
              style={{ padding: '7px 14px', fontSize: 12.5 }}
              onClick={onOpenUsMap}
            >
              Pick U.S. Region
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
