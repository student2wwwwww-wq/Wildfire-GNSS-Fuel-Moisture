// Pure-SVG scientific telemetry charts for Firewatch: The Parking Network:
//   1. GnssSkyplotChart: Polar (Azimuth x Elevation) skyplot showing vehicle elevation mask
//      and QC-passed vs QC-rejected 15-second GNSS epochs.
//   2. AttenuationSeriesChart: Per-epoch A_raw (dB) vs calibrated A_corrected (dB) curve.
//   3. NetworkTrajectoryChart: Dual-axis Coverage % and Mean Uncertainty σ over sim time.

import type { EpochSample, MetricsPoint } from '../models/types.ts'

interface GnssSkyplotProps {
  samples: EpochSample[]
  minElevationMaskDeg: number
  vehicleName: string
}

/** Polar skyplot: center = 90° zenith, outer circle = 0° horizon. */
export function GnssSkyplotChart({
  samples,
  minElevationMaskDeg,
  vehicleName,
}: GnssSkyplotProps) {
  const cx = 86
  const cy = 86
  const rMax = 68
  const maskR = rMax * (1 - Math.max(0, Math.min(85, minElevationMaskDeg)) / 90)

  // Show up to the latest 48 epochs for visual clarity
  const recent = samples.slice(-48)

  return (
    <div className="fw-chart-card">
      <div className="fw-chart-header">
        <strong>GNSS Polar Skyplot (Az × El)</strong>
        <span className="fw-prov-pill sim">SIMULATED 15s</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <svg
          width="156"
          height="156"
          viewBox="0 0 172 172"
          role="img"
          aria-label={`GNSS polar skyplot for ${vehicleName} showing ${recent.length} epochs and ${minElevationMaskDeg} degree elevation mask`}
          style={{ flexShrink: 0 }}
        >
          {/* Horizon sky background */}
          <circle cx={cx} cy={cy} r={rMax} fill="#F4F8F5" stroke="#9CB5AA" strokeWidth="1.2" />

          {/* Shaded low-elevation mask annulus (below vehicle minElevationMaskDeg) */}
          <path
            d={`M ${cx} ${cy - rMax} A ${rMax} ${rMax} 0 1 0 ${cx} ${cy + rMax} A ${rMax} ${rMax} 0 1 0 ${cx} ${cy - rMax} Z M ${cx} ${cy - maskR} A ${maskR} ${maskR} 0 1 1 ${cx} ${cy + maskR} A ${maskR} ${maskR} 0 1 1 ${cx} ${cy - maskR} Z`}
            fill="#F59E0B"
            fillOpacity="0.16"
            fillRule="evenodd"
          />
          <circle
            cx={cx}
            cy={cy}
            r={maskR}
            fill="none"
            stroke="#D97706"
            strokeWidth="1.1"
            strokeDasharray="3 3"
          />

          {/* 30° and 60° elevation rings */}
          {[30, 60].map((el) => {
            const rr = rMax * (1 - el / 90)
            return (
              <g key={el}>
                <circle cx={cx} cy={cy} r={rr} fill="none" stroke="#B7CCC2" strokeWidth="0.9" strokeDasharray="2 3" />
                <text
                  x={cx + 3}
                  y={cy - rr + 8}
                  fontSize="7.5"
                  fill="#52706A"
                  fontFamily="ui-monospace, monospace"
                >
                  {el}°
                </text>
              </g>
            )
          })}

          {/* Crosshairs & Cardinal Labels */}
          <line x1={cx - rMax} y1={cy} x2={cx + rMax} y2={cy} stroke="#C7D8D0" strokeWidth="0.8" />
          <line x1={cx} y1={cy - rMax} x2={cx} y2={cy + rMax} stroke="#C7D8D0" strokeWidth="0.8" />
          <text x={cx} y={12} textAnchor="middle" fontSize="9" fontWeight="750" fill="#123B32">N</text>
          <text x={cx} y={168} textAnchor="middle" fontSize="9" fontWeight="750" fill="#52706A">S</text>
          <text x={162} y={cy + 3} textAnchor="middle" fontSize="9" fontWeight="750" fill="#52706A">E</text>
          <text x={10} y={cy + 3} textAnchor="middle" fontSize="9" fontWeight="750" fill="#52706A">W</text>

          {/* Plotted satellite epoch samples */}
          {recent.map((s) => {
            const azRad = ((s.azimuthDeg - 90) * Math.PI) / 180
            const r = rMax * (1 - Math.max(0, Math.min(90, s.elevationDeg)) / 90)
            const px = cx + Math.cos(azRad) * r
            const py = cy + Math.sin(azRad) * r
            if (s.valid) {
              return (
                <circle
                  key={s.epochIndex}
                  cx={px.toFixed(1)}
                  cy={py.toFixed(1)}
                  r="3.2"
                  fill="#15803D"
                  fillOpacity="0.82"
                  stroke="#FFFFFF"
                  strokeWidth="0.8"
                />
              )
            }
            return (
              <g key={s.epochIndex} transform={`translate(${px.toFixed(1)} ${py.toFixed(1)})`}>
                <line x1="-2.8" y1="-2.8" x2="2.8" y2="2.8" stroke="#DC2626" strokeWidth="1.5" />
                <line x1="2.8" y1="-2.8" x2="-2.8" y2="2.8" stroke="#DC2626" strokeWidth="1.5" />
              </g>
            )
          })}
        </svg>

        <div style={{ fontSize: 11, color: '#395550', lineHeight: 1.45, flex: 1, minWidth: 0 }}>
          <div>
            <strong style={{ color: '#123B32' }}>Mask:</strong> {minElevationMaskDeg}° min el.
          </div>
          <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 99, background: '#15803D', display: 'inline-block' }} />
            <span>Valid QC ({recent.filter((s) => s.valid).length})</span>
          </div>
          <div style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ color: '#DC2626', fontWeight: 800, lineHeight: 1 }}>×</span>
            <span>Rejected ({recent.filter((s) => !s.valid).length})</span>
          </div>
          <div style={{ marginTop: 5, fontSize: 10, color: '#5c7570' }}>
            Amber outer band shows blocked low-elevation sky below receiver mask.
          </div>
        </div>
      </div>
    </div>
  )
}

interface AttenuationSeriesProps {
  samples: EpochSample[]
}

/** Dual-curve A_raw vs A_corrected (dB) over 15-second GNSS epochs. */
export function AttenuationSeriesChart({ samples }: AttenuationSeriesProps) {
  const validOrAttempted = samples.slice(-40)
  const validOnly = validOrAttempted.filter((s) => s.valid)
  const w = 296
  const h = 92
  const padL = 28
  const padR = 8
  const padT = 10
  const padB = 18
  const plotW = w - padL - padR
  const plotH = h - padT - padB

  if (validOrAttempted.length === 0) {
    return null
  }

  const allVals = validOnly.flatMap((s) => [s.aRawDb, s.aCorrectedDb])
  const minVal = allVals.length > 0 ? Math.floor(Math.min(...allVals) - 0.8) : 0
  const maxVal = allVals.length > 0 ? Math.ceil(Math.max(...allVals) + 0.8) : 8
  const span = Math.max(2, maxVal - minVal)

  const xOf = (idx: number) =>
    padL + (validOrAttempted.length <= 1 ? plotW / 2 : (idx / (validOrAttempted.length - 1)) * plotW)
  const yOf = (val: number) => padT + (1 - (val - minVal) / span) * plotH

  const buildPath = (pick: (s: EpochSample) => number) => {
    const segs: string[] = []
    let penDown = false
    validOrAttempted.forEach((s, i) => {
      if (!s.valid) {
        penDown = false
        return
      }
      const x = xOf(i).toFixed(1)
      const y = yOf(pick(s)).toFixed(1)
      segs.push(`${penDown ? 'L' : 'M'}${x},${y}`)
      penDown = true
    })
    return segs.join(' ')
  }

  const rawPath = buildPath((s) => s.aRawDb)
  const corrPath = buildPath((s) => s.aCorrectedDb)

  return (
    <div className="fw-chart-card">
      <div className="fw-chart-header">
        <strong>Attenuation Calibration (dB)</strong>
        <span style={{ fontSize: 10, fontFamily: 'ui-monospace, monospace', color: '#4b6561' }}>
          {validOnly.length}/{validOrAttempted.length} valid
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label="Dual-receiver GNSS attenuation time series comparing raw and calibrated dB"
      >
        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((t) => {
          const gy = padT + t * plotH
          const gVal = maxVal - t * span
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="#E2EAE5" strokeWidth="1" />
              <text x={padL - 4} y={gy + 3} textAnchor="end" fontSize="8" fill="#64748B" fontFamily="ui-monospace, monospace">
                {gVal.toFixed(0)}
              </text>
            </g>
          )
        })}

        {/* Rejected epoch ticks along baseline */}
        {validOrAttempted.map((s, i) =>
          !s.valid ? (
            <circle
              key={`rej_${s.epochIndex}`}
              cx={xOf(i).toFixed(1)}
              cy={(padT + plotH - 2).toFixed(1)}
              r="2.2"
              fill="#DC2626"
              opacity="0.75"
            />
          ) : null,
        )}

        {/* Raw attenuation curve (dashed slate) */}
        {rawPath && (
          <path d={rawPath} fill="none" stroke="#64748B" strokeWidth="1.5" strokeDasharray="3 2.5" strokeLinecap="round" />
        )}

        {/* Corrected attenuation curve (solid forest green) */}
        {corrPath && (
          <path d={corrPath} fill="none" stroke="#123B32" strokeWidth="2.1" strokeLinecap="round" />
        )}

        {/* Explicit point markers for isolated valid epochs (prevents 1-point subpaths from disappearing) */}
        {validOrAttempted.map((s, i) => {
          if (!s.valid) return null
          const prevValid = i > 0 && validOrAttempted[i - 1].valid
          const nextValid = i < validOrAttempted.length - 1 && validOrAttempted[i + 1].valid
          if (prevValid || nextValid) return null
          return (
            <g key={`pt_${s.epochIndex}`}>
              <circle cx={xOf(i).toFixed(1)} cy={yOf(s.aRawDb).toFixed(1)} r="2.2" fill="#64748B" />
              <circle cx={xOf(i).toFixed(1)} cy={yOf(s.aCorrectedDb).toFixed(1)} r="2.6" fill="#123B32" />
            </g>
          )
        })}

        {/* Clear inline message when capability-gated or 100% QC-rejected */}
        {validOnly.length === 0 && (
          <text
            x={(padL + w - padR) / 2}
            y={padT + plotH * 0.48}
            textAnchor="middle"
            fontSize="8.5"
            fill="#92400E"
            fontWeight="700"
          >
            0 valid raw C/N0 epochs (capability or QC gated)
          </text>
        )}

        {/* X axis caption */}
        <text x={padL} y={h - 4} fontSize="8" fill="#5c7570" fontFamily="ui-monospace, monospace">
          Epoch #{validOrAttempted[0].epochIndex + 1}
        </text>
        <text x={w - padR} y={h - 4} textAnchor="end" fontSize="8" fill="#5c7570" fontFamily="ui-monospace, monospace">
          #{validOrAttempted[validOrAttempted.length - 1].epochIndex + 1} (15s step)
        </text>
      </svg>
      <div style={{ display: 'flex', gap: 10, fontSize: 10, color: '#455e59', marginTop: 3, flexWrap: 'wrap' }}>
        <span>
          <i style={{ display: 'inline-block', width: 12, borderTop: '2px dashed #64748B', verticalAlign: 'middle', marginRight: 4 }} />
          A_raw (dB)
        </span>
        <span>
          <i style={{ display: 'inline-block', width: 12, borderTop: '2.5px solid #123B32', verticalAlign: 'middle', marginRight: 4 }} />
          A_corrected
        </span>
        <span>
          <i style={{ display: 'inline-block', width: 6, height: 6, borderRadius: 99, background: '#DC2626', verticalAlign: 'middle', marginRight: 4 }} />
          QC reject
        </span>
      </div>
    </div>
  )
}

interface NetworkTrajectoryProps {
  history: MetricsPoint[]
  targetCoveragePct?: number
  compact?: boolean
}

/** Dual-curve Coverage % and Mean Uncertainty σ convergence over simulated minutes. */
export function NetworkTrajectoryChart({
  history,
  targetCoveragePct,
  compact = false,
}: NetworkTrajectoryProps) {
  const w = compact ? 296 : 440
  const h = compact ? 92 : 108
  const padL = 30
  const padR = 30
  const padT = 10
  const padB = 18
  const plotW = w - padL - padR
  const plotH = h - padT - padB

  const pts = history.length > 0 ? history : [{ simMinute: 0, coveragePct: 0, meanUncertainty: 1, validEpochs: 0 }]
  const maxMin = Math.max(10, pts[pts.length - 1].simMinute)

  const xOf = (m: number) => padL + (m / maxMin) * plotW
  const yCov = (pct: number) => padT + (1 - Math.max(0, Math.min(100, pct)) / 100) * plotH
  const yUnc = (u: number) => padT + (1 - Math.max(0, Math.min(1, u))) * plotH

  const covPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.simMinute).toFixed(1)},${yCov(p.coveragePct).toFixed(1)}`)
    .join(' ')
  const uncPath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.simMinute).toFixed(1)},${yUnc(p.meanUncertainty).toFixed(1)}`)
    .join(' ')

  const latest = pts[pts.length - 1]

  return (
    <div className="fw-chart-card">
      <div className="fw-chart-header">
        <strong>Network Convergence Trajectory</strong>
        <span className="fw-prov-pill model">MODEL ESTIMATES</span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label="Coverage percentage and mean uncertainty sigma trajectory over simulated time"
      >
        {[0, 0.5, 1].map((t) => {
          const gy = padT + t * plotH
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={w - padR} y2={gy} stroke="#E2EAE5" strokeWidth="1" />
              <text x={padL - 4} y={gy + 3} textAnchor="end" fontSize="8" fill="#15803D" fontFamily="ui-monospace, monospace">
                {Math.round((1 - t) * 100)}%
              </text>
              <text x={w - padR + 4} y={gy + 3} textAnchor="start" fontSize="8" fill="#C2410C" fontFamily="ui-monospace, monospace">
                {(1 - t).toFixed(1)}
              </text>
            </g>
          )
        })}

        {targetCoveragePct !== undefined && (
          <g>
            <line
              x1={padL}
              y1={yCov(targetCoveragePct)}
              x2={w - padR}
              y2={yCov(targetCoveragePct)}
              stroke="#4CAF78"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <text
              x={w - padR - 3}
              y={Math.max(padT + 8, yCov(targetCoveragePct) - 3)}
              textAnchor="end"
              fontSize="7.5"
              fontWeight="700"
              fill="#15803D"
              fontFamily="ui-monospace, monospace"
            >
              Target {targetCoveragePct}%
            </text>
          </g>
        )}

        <path d={covPath} fill="none" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" />
        <path d={uncPath} fill="none" stroke="#FF703D" strokeWidth="1.9" strokeDasharray="4 2.5" strokeLinecap="round" />

        {/* End dots */}
        <circle cx={xOf(latest.simMinute)} cy={yCov(latest.coveragePct)} r="3.2" fill="#15803D" />
        <circle cx={xOf(latest.simMinute)} cy={yUnc(latest.meanUncertainty)} r="3.2" fill="#FF703D" />

        <text x={padL} y={h - 4} fontSize="8" fill="#5c7570" fontFamily="ui-monospace, monospace">
          T+0m
        </text>
        <text x={w - padR} y={h - 4} textAnchor="end" fontSize="8" fill="#5c7570" fontFamily="ui-monospace, monospace">
          T+{Math.round(maxMin)}m
        </text>
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#455e59', marginTop: 3, flexWrap: 'wrap', gap: 6 }}>
        <span>
          <i style={{ display: 'inline-block', width: 11, borderTop: '2.5px solid #15803D', verticalAlign: 'middle', marginRight: 4 }} />
          Coverage ({latest.coveragePct.toFixed(1)}%)
        </span>
        <span>
          <i style={{ display: 'inline-block', width: 11, borderTop: '2px dashed #FF703D', verticalAlign: 'middle', marginRight: 4 }} />
          Mean σ ({latest.meanUncertainty.toFixed(2)})
        </span>
      </div>
    </div>
  )
}
