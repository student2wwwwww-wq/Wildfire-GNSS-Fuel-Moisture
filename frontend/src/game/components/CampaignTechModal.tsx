// Campaign Research Grant & Field Tech Upgrade Lab Modal.
// Lets players invest earned Grant Points (GP) from campaign wins and tactical directives
// into 4 toggleable GNSS / field-verification upgrades, or refund/disable them at any time
// to test pure baseline difficulty. All upgrades are explicitly labeled SIMULATED CAMPAIGN TECH.

import { Award, CheckCircle2, Cpu, Lock, RotateCcw, Sparkles, ToggleLeft, ToggleRight, X } from 'lucide-react'
import type { TechUpgradeId } from '../models/types.ts'
import { TECH_UPGRADES } from '../engine/techCatalog.ts'
import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'
import { getGrantPoolSummary, type PlayerProgress } from '../storage/progressStore.ts'

interface CampaignTechModalProps {
  progress: PlayerProgress
  appliedUpgrades: TechUpgradeId[]
  onUnlockUpgrade: (id: TechUpgradeId) => void
  onToggleUpgrade: (id: TechUpgradeId) => void
  onResetUpgrades: () => void
  onApplyAndRestart: () => void
  onClose: () => void
}

export function CampaignTechModal({
  progress,
  appliedUpgrades,
  onUnlockUpgrade,
  onToggleUpgrade,
  onResetUpgrades,
  onApplyAndRestart,
  onClose,
}: CampaignTechModalProps) {
  const pool = getGrantPoolSummary(progress)
  const loadoutChanged =
    pool.activeUpgrades.length !== appliedUpgrades.length ||
    pool.activeUpgrades.some((id) => !appliedUpgrades.includes(id))

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Campaign Research Grants and Field Tech Upgrades"
    >
      <div className="fw-modal" style={{ maxWidth: 740 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="fw-prov-pill sim">SIMULATED CAMPAIGN TECH</span>
              <span style={{ fontSize: 11, fontWeight: 750, color: '#123B32', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Cross-Level Progression & Calibration Lab
              </span>
            </div>
            <h2 style={{ margin: '5px 0 3px', fontSize: 21, fontWeight: 800, color: '#123B32' }}>
              <Cpu size={19} style={{ marginRight: 7, verticalAlign: '-3px' }} />
              Field Research Grants & Tech Loadout
            </h2>
            <p style={{ margin: 0, fontSize: 12.5, color: '#475e5a', lineHeight: 1.45 }}>
              Earn Research Grant Points (<b>GP</b>) by completing U.S. campaign chapters (+2 GP), earning A/S ratings (+1 GP),
              beating the random fleet baseline (+1 GP), and fulfilling secondary tactical directives (+1 GP each). Toggle any upgrade off at any time to play stock baseline rules.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close tech lab"
            onClick={onClose}
            style={{ background: 'none', border: 0, cursor: 'pointer', color: '#475e5a', padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Grant Point Summary Strip */}
        <div
          style={{
            marginTop: 12,
            padding: '10px 13px',
            borderRadius: 11,
            background: '#edf6f0',
            border: '1px solid #9fd5b4',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: '#3b6859' }}>
                Available Stipend
              </div>
              <strong style={{ fontSize: 19, color: '#123B32', fontFamily: 'ui-monospace, monospace' }}>
                {pool.availableGp} GP
              </strong>
            </div>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: '#3b6859' }}>
                Total Earned
              </div>
              <strong style={{ fontSize: 15, color: '#1e463d', fontFamily: 'ui-monospace, monospace' }}>
                {pool.totalEarnedGp} GP
              </strong>
            </div>
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: '#3b6859' }}>
                Active Upgrades
              </div>
              <strong style={{ fontSize: 15, color: '#1e463d', fontFamily: 'ui-monospace, monospace' }}>
                {pool.activeUpgrades.length} / {TECH_UPGRADES.length}
              </strong>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {pool.unlockedUpgrades.length > 0 && (
              <button
                type="button"
                className="fw-mini-btn"
                onClick={onResetUpgrades}
                title="Refund 100% of spent Grant Points to respec your loadout"
              >
                <RotateCcw size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                Refund All ({pool.spentGp} GP)
              </button>
            )}
          </div>
        </div>

        {/* 4 Scientific Upgrade Cards */}
        <div className="fw-tech-grid" style={{ marginTop: 13 }}>
          {TECH_UPGRADES.map((up) => {
            const unlocked = pool.unlockedUpgrades.includes(up.id)
            const active = pool.activeUpgrades.includes(up.id)
            const appliedNow = appliedUpgrades.includes(up.id)
            const canAfford = pool.availableGp >= up.costGp

            return (
              <div
                key={up.id}
                className={`fw-tech-card ${unlocked ? (active ? 'active' : 'paused') : ''}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 13.5, color: '#123B32', display: 'block' }}>
                      {up.title}
                    </strong>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: active ? '#15803d' : '#64748b' }}>
                      {unlocked
                        ? active
                          ? appliedNow
                            ? '● ACTIVE IN MISSION'
                            : '● QUEUED (APPLY ON RESTART)'
                          : '○ UNLOCKED (PAUSED)'
                        : `Cost: ${up.costGp} GP`}
                    </span>
                  </div>

                  {unlocked ? (
                    <button
                      type="button"
                      className={`fw-mini-btn ${active ? 'primary' : ''}`}
                      onClick={() => onToggleUpgrade(up.id)}
                      title={active ? 'Disable upgrade for baseline testing' : 'Enable upgrade'}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      {active ? <ToggleRight size={13} /> : <ToggleLeft size={13} />}
                      {active ? 'Active' : 'Off'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="fw-mini-btn primary"
                      disabled={!canAfford}
                      onClick={() => onUnlockUpgrade(up.id)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      {canAfford ? <Sparkles size={11} /> : <Lock size={11} />}
                      Unlock ({up.costGp} GP)
                    </button>
                  )}
                </div>

                <p style={{ margin: '6px 0 4px', fontSize: 12, color: '#27443f', lineHeight: 1.4 }}>
                  {up.summary}
                </p>
                <div style={{ fontSize: 10.8, color: '#58706b', lineHeight: 1.35 }}>
                  <i>Physics basis (sim):</i> {up.scienceNote}
                </div>
              </div>
            )
          })}
        </div>

        {/* Campaign Chapter Stipend Ledger */}
        <section style={{ marginTop: 14 }}>
          <h3 style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#3b6158', marginBottom: 6 }}>
            <Award size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
            Campaign Chapter Grant Ledger
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 6 }}>
            {CAMPAIGN_LEVELS.map((lvl) => {
              const rec = progress.scenarios[lvl.id]
              const gp = rec?.bestGrantPoints ?? (rec && rec.wins > 0 ? 2 : 0)
              return (
                <div
                  key={lvl.id}
                  style={{
                    padding: '6px 9px',
                    borderRadius: 8,
                    background: gp > 0 ? '#f1faf4' : '#f5f6f3',
                    border: `1px solid ${gp > 0 ? '#9fd5b4' : '#dce2dc'}`,
                    fontSize: 11,
                  }}
                >
                  <div style={{ fontWeight: 750, color: '#123B32', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Lv {lvl.levelNumber} · {lvl.stateCode}</span>
                    <span>{gp}/7 GP</span>
                  </div>
                  <div style={{ color: '#566d68', fontSize: 10.5, marginTop: 2 }}>
                    {rec && rec.wins > 0 ? (
                      <>
                        <CheckCircle2 size={10} style={{ marginRight: 3, verticalAlign: '-1px', color: '#16a34a' }} />
                        Best {rec.bestRating} ({rec.bestScore})
                      </>
                    ) : (
                      'Uncompleted'
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid #d5ded7',
          }}
        >
          <span style={{ fontSize: 11.5, color: '#4d6661' }}>
            {loadoutChanged
              ? 'Tech loadout changed — restart mission to apply new budget, field crew, or firmware settings.'
              : 'Current mission matches your active tech loadout.'}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            {loadoutChanged && (
              <button
                type="button"
                className="fw-mini-btn primary"
                style={{ padding: '7px 13px', fontSize: 12 }}
                onClick={onApplyAndRestart}
              >
                Apply Loadout & Restart Mission
              </button>
            )}
            <button
              type="button"
              className="fw-mini-btn"
              style={{ padding: '7px 14px', fontSize: 12 }}
              onClick={onClose}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
