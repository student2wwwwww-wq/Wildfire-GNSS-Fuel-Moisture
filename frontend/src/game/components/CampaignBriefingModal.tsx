// Progressive 5-Act Field Operations Dossier & Campaign Briefing Modal.
// Frames each U.S. landform chapter within "After the headlines · Every Car Can Help."
// while preserving strict separation between simulated gameplay and live/historical data.

import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  Flame,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type { GameState, ScenarioId } from '../models/types.ts'
import type { RegionalLiveFireSummary } from '../engine/firmsProjection.ts'
import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'
import type { PlayerProgress } from '../storage/progressStore.ts'

interface CampaignBriefingModalProps {
  state: GameState
  progress: PlayerProgress
  liveFireSummary: RegionalLiveFireSummary | null
  onSelectScenario: (id: ScenarioId) => void
  onStartDemoFlow: () => void
  onClose: () => void
}

export function CampaignBriefingModal({
  state,
  progress,
  liveFireSummary,
  onSelectScenario,
  onStartDemoFlow,
  onClose,
}: CampaignBriefingModalProps) {
  const { scenario, region } = state
  const nar = scenario.narrative
  const completedCount = CAMPAIGN_LEVELS.filter((lvl) => (progress.scenarios[lvl.id]?.wins ?? 0) > 0).length

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Campaign operations briefing and dossier"
    >
      <div className="fw-modal" style={{ maxWidth: 820 }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="fw-prov-pill sim">SIMULATED MISSION</span>
              <span style={{ fontSize: 11, fontWeight: 750, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#427465' }}>
                {nar?.chapterLabel ?? `${scenario.title} · ${region.landformLabel}`}
              </span>
            </div>
            <h2 style={{ margin: '4px 0 3px', fontSize: 21, fontWeight: 780 }}>
              {scenario.title}
            </h2>
            <div style={{ fontSize: 12.5, color: '#475e5a' }}>
              {region.name}, {region.stateCode} · {region.elevationRangeM[0]}–{region.elevationRangeM[1]} m relief · Seed #{state.seed}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close mission briefing"
            onClick={onClose}
            style={{ background: 'none', border: 0, cursor: 'pointer', color: '#475e5a', padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        {/* 5-Chapter Campaign Progression Rail */}
        <section style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 750, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#123B32' }}>
              <BookOpen size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
              After the Headlines · 5-Chapter U.S. Blind-Spot Campaign
            </span>
            <span style={{ fontSize: 11, fontFamily: 'ui-monospace, monospace', color: '#2b5850', fontWeight: 700 }}>
              {completedCount}/5 Chapters Cleared
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 7 }}>
            {CAMPAIGN_LEVELS.map((lvl) => {
              const isCurrent = lvl.id === scenario.id
              const rec = progress.scenarios[lvl.id]
              const cleared = (rec?.wins ?? 0) > 0
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => onSelectScenario(lvl.id)}
                  style={{
                    textAlign: 'left',
                    border: isCurrent ? '2px solid #FF703D' : cleared ? '1.5px solid #4CAF78' : '1px solid #cbd7cf',
                    background: isCurrent ? '#fff4ee' : cleared ? '#effaf3' : '#fff',
                    borderRadius: 10,
                    padding: '7px 9px',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        background: isCurrent ? '#FF703D' : '#123B32',
                        color: isCurrent ? '#142B2B' : '#8EE5B6',
                        padding: '1px 6px',
                        borderRadius: 999,
                      }}
                    >
                      CH {lvl.levelNumber} · {lvl.stateCode}
                    </span>
                    {cleared && <CheckCircle2 size={13} color="#15803D" />}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 750, color: '#142B2B', lineHeight: 1.25 }}>
                    {lvl.regionName}
                  </div>
                  <div style={{ fontSize: 10, color: '#526a65', marginTop: 2 }}>
                    {rec ? `Best ${rec.bestRating} (${rec.bestScore})` : lvl.subtitle.split('·')[1]?.trim() ?? lvl.landform}
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* Active Chapter Field Dispatch Dossier */}
        <section
          style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 10,
          }}
        >
          <div style={{ background: '#fff', border: '1px solid #d5ded7', borderRadius: 12, padding: '12px 14px' }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#C2410C' }}>
              <Radio size={12} style={{ marginRight: 5, verticalAlign: '-1px' }} />
              Incoming Field Dispatch · {nar?.dispatchCaller ?? 'Regional Operations'}
            </div>
            <p style={{ margin: '7px 0 8px', fontSize: 12.5, lineHeight: 1.5, color: '#1e3a36' }}>
              {nar?.headlineGap ?? scenario.briefing}
            </p>
            <div
              style={{
                background: '#edf5ef',
                borderLeft: '3px solid #123B32',
                padding: '7px 10px',
                borderRadius: '0 8px 8px 0',
                fontSize: 12,
                color: '#142B2B',
                lineHeight: 1.45,
              }}
            >
              <strong>Operational Order:</strong> {nar?.operationalOrder ?? scenario.briefing}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ background: '#fff', border: '1px solid #d5ded7', borderRadius: 12, padding: '11px 13px', fontSize: 12 }}>
              <strong style={{ color: '#123B32', display: 'block', marginBottom: 4 }}>
                <Compass size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                Scientific Focus &amp; Fleet Match
              </strong>
              <div style={{ color: '#3b5752', lineHeight: 1.45 }}>
                {nar?.scienceFocus ?? 'Spatial uncertainty reduction and dual-receiver attenuation calibration.'}
              </div>
              {scenario.recommendedSpecialtyTip && (
                <div style={{ marginTop: 6, color: '#123B32', fontWeight: 650 }}>
                  ★ {scenario.recommendedSpecialtyTip}
                </div>
              )}
            </div>

            {/* Scheduled Dynamic Events Preview */}
            {scenario.dynamicEvents.length > 0 && (
              <div style={{ background: '#fff7f2', border: '1px solid #f7c0a3', borderRadius: 12, padding: '10px 13px', fontSize: 11.5 }}>
                <strong style={{ color: '#9A3412', display: 'block', marginBottom: 4 }}>
                  <AlertTriangle size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
                  Expected Field Shifts (Simulated Timeline)
                </strong>
                {scenario.dynamicEvents.map((ev) => (
                  <div key={ev.id} style={{ color: '#5c3a29', marginTop: 3 }}>
                    <code style={{ fontWeight: 700, color: '#9A3412' }}>T+{ev.triggerAtSimMin}m</code> ·{' '}
                    <strong>{ev.title}:</strong> {ev.description}
                  </div>
                ))}
              </div>
            )}

            {/* Real Live NASA FIRMS Situational Context Card */}
            <div style={{ background: '#f5f8f7', border: '1px solid #cbd9d4', borderRadius: 12, padding: '10px 13px', fontSize: 11.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong style={{ color: '#991B1B' }}>
                  <Flame size={13} style={{ marginRight: 4, verticalAlign: '-2px' }} />
                  Live NASA FIRMS 24h Context
                </strong>
                <span className="fw-prov-pill live">LIVE CONTEXT</span>
              </div>
              <div style={{ marginTop: 4, color: '#3f5954', lineHeight: 1.45 }}>
                {liveFireSummary && liveFireSummary.isLive ? (
                  <>
                    <strong>{liveFireSummary.inRegionFirmsCount}</strong> VIIRS 24h hotspot(s)
                    {liveFireSummary.inRegionCalfireCount > 0 && (
                      <>
                        {' '}
                        + <strong>{liveFireSummary.inRegionCalfireCount}</strong> active CAL FIRE incident(s)
                      </>
                    )}{' '}
                    inside this regional viewport ·{' '}
                    <strong>{liveFireSummary.nearby100KmCount}</strong> active within 100 km
                    {liveFireSummary.nearestHotspot && (
                      <>
                        {' '}
                        (nearest: {liveFireSummary.nearestHotspot.distanceKm} km {liveFireSummary.nearestHotspot.bearing}
                        {liveFireSummary.nearestHotspot.frp !== undefined ? `, FRP ${liveFireSummary.nearestHotspot.frp} MW` : ''}).
                      </>
                    )}
                    <div style={{ fontSize: 10.5, color: '#617772', marginTop: 2 }}>
                      Context only — never alters synthetic ground-truth moisture or predicts wildfire ignition.
                    </div>
                  </>
                ) : (
                  'Offline or feed unavailable — game continues 100% offline using deterministic simulated terrain and historical context corridors.'
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Scientific Provenance Transparency Strip */}
        <section
          style={{
            marginTop: 12,
            background: '#edf3ee',
            border: '1px solid #cad8cd',
            borderRadius: 10,
            padding: '8px 11px',
            fontSize: 11,
            color: '#2d4944',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <ShieldCheck size={14} color="#123B32" />
          <strong>Data Provenance:</strong>
          <span className="fw-prov-pill sim">SIMULATED DATA</span> 15s epochs &amp; terrain truth
          <span className="fw-prov-pill model">MODEL ESTIMATES</span> Gaussian σ field
          <span className="fw-prov-pill live">LIVE WILDFIRE CONTEXT</span> NASA FIRMS 24h
          <span className="fw-prov-pill hw">PLANNED HARDWARE</span> Opt-in vehicle GNSS
        </section>

        {/* Footer Actions */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginTop: 14,
            paddingTop: 11,
            borderTop: '1px solid #d5ded7',
          }}
        >
          <button
            type="button"
            className="fw-mini-btn"
            style={{ padding: '7px 12px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => {
              onClose()
              onStartDemoFlow()
            }}
          >
            <Sparkles size={13} color="#FF703D" />
            Launch Guided Judge Demo
          </button>

          <button
            type="button"
            className="fw-mini-btn primary"
            style={{ padding: '8px 16px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            onClick={onClose}
          >
            <Play size={13} />
            Begin / Resume Chapter Operations
          </button>
        </div>
      </div>
    </div>
  )
}
