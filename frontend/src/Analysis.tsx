import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertTriangle, BarChart3, Play } from 'lucide-react'
import { fetchNmriLfmcCorrelation, fetchSites } from './api'
import { ModeBadge } from './components/ModeBadge'
import type { CorrelationResponse, CorrelationStats, SiteRecord } from './types'

const SPECIES = [
  { id: 'chamise', label: 'Chamise (New Growth)' },
  { id: 'chamise_old_growth', label: 'Old-Growth Chamise' },
  { id: 'sage_black', label: 'Black Sage' },
  { id: 'ceanothus_bigpod', label: 'Bigpod Ceanothus' },
]

function fmtNum(v: number | undefined, digits = 3): string {
  return v === undefined || Number.isNaN(v) ? '—' : v.toFixed(digits)
}

function StatsRow({ label, stats }: { label: string; stats: CorrelationStats | undefined }) {
  if (!stats) return null
  return (
    <tr>
      <td className="fw-semibold">{label}</td>
      <td className="mono">{stats.matched_count}</td>
      <td>
        <span className={`badge ${stats.status === 'OK' ? 'text-bg-success' : 'text-bg-secondary'}`}>
          {stats.status}
        </span>
      </td>
      <td className="mono">{fmtNum(stats.pearson)}</td>
      <td className="mono">
        {stats.pearson_ci95
          ? `[${stats.pearson_ci95[0].toFixed(3)}, ${stats.pearson_ci95[1].toFixed(3)}]`
          : '—'}
      </td>
      <td className="mono">{fmtNum(stats.spearman)}</td>
      <td className="mono">{fmtNum(stats.r_squared)}</td>
      <td className="mono">
        {stats.mae !== undefined && stats.rmse !== undefined
          ? `${stats.mae.toFixed(2)} / ${stats.rmse.toFixed(2)} pp`
          : '—'}
      </td>
    </tr>
  )
}

export default function Analysis() {
  const [pboSites, setPboSites] = useState<SiteRecord[]>([])
  const [siteId, setSiteId] = useState('pbo_h2o:ctdm')
  const [species, setSpecies] = useState('chamise')
  const [maxDistanceM, setMaxDistanceM] = useState(1000)
  const [maxHours, setMaxHours] = useState(24)
  const [allowUnknown, setAllowUnknown] = useState(false)
  const [showRef79, setShowRef79] = useState(true)
  const [response, setResult] = useState<CorrelationResponse | null>(null)
  const requestId = useRef(0)
  const current = JSON.stringify([siteId, species, maxDistanceM, maxHours, allowUnknown])
  const [submitted, setSubmitted] = useState(current)
  const result = submitted === current ? response : null
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const runAnalysis = useCallback(
    async (opts: {
      site_id: string
      species: string
      max_distance_m: number
      max_hours: number
      allow_unknown: boolean
    }) => {
      const id = ++requestId.current
      setSubmitted(JSON.stringify([opts.site_id, opts.species, opts.max_distance_m, opts.max_hours, opts.allow_unknown]))
      setResult(null)
      setLoading(true)
      setError(null)
      try {
        const res = await fetchNmriLfmcCorrelation(opts)
        if (id === requestId.current) setResult(res)
      } catch (err) {
        if (id === requestId.current) setError(err instanceof Error ? err.message : 'Correlation request failed')
      } finally {
        if (id === requestId.current) setLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    let active = true
    fetchSites('pbo_h2o', 200)
      .then((res) => {
        if (active) setPboSites(res.sites)
      })
      .catch(() => {})
    const initial = () => active && requestId.current === 0
    fetchNmriLfmcCorrelation({
      site_id: 'pbo_h2o:ctdm',
      species: 'chamise',
      max_distance_m: 1000,
      max_hours: 24,
      allow_unknown: false,
    })
      .then(res => {
        if (initial()) setResult(res)
      })
      .catch(err => {
        if (initial()) setError(err instanceof Error ? err.message : 'Correlation request failed')
      })
      .finally(() => {
        if (initial()) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const isRelaxed = maxDistanceM > 1000 || allowUnknown

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
          <h2 className="h4 fw-bold mb-0">Do GNSS reflections track fuel moisture?</h2>
          <ModeBadge mode="historical" label="REAL POSTGIS DATA" />
        </div>
        <p className="text-muted small mb-0">
          Compare PBO H2O reflection records with historical Dryad foliage samples. Start at 1 km, then try 2 km to see how the sample changes.
        </p>
      </div>

      {/* Controls */}
      <div className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <BarChart3 size={16} color="#0284c7" />
            <span className="fw-bold small">Match Policy Controls (<code>GET /api/v1/analysis/nmri-lfmc</code>)</span>
          </div>
          <div className="d-flex gap-2 flex-wrap">
            <button
              type="button"
              className="btn btn-xs btn-outline-secondary py-1 px-2"
              style={{ fontSize: '0.73rem' }}
              onClick={() => {
                setSiteId('pbo_h2o:ctdm')
                setSpecies('chamise')
                setMaxDistanceM(1000)
                setMaxHours(24)
                setAllowUnknown(false)
                void runAnalysis({
                  site_id: 'pbo_h2o:ctdm',
                  species: 'chamise',
                  max_distance_m: 1000,
                  max_hours: 24,
                  allow_unknown: false,
                })
              }}
            >
              Strict Default (1,000 m)
            </button>
            <button
              type="button"
              className="btn btn-xs btn-outline-primary py-1 px-2"
              style={{ fontSize: '0.73rem' }}
              onClick={() => {
                setSiteId('pbo_h2o:ctdm')
                setSpecies('chamise')
                setMaxDistanceM(2000)
                setMaxHours(24)
                setAllowUnknown(true)
                void runAnalysis({
                  site_id: 'pbo_h2o:ctdm',
                  species: 'chamise',
                  max_distance_m: 2000,
                  max_hours: 24,
                  allow_unknown: true,
                })
              }}
            >
              Exploratory 2 km (ctdm · Chamise)
            </button>
          </div>
        </div>

        <div className="sci-card-body">
          <div className="row g-3 align-items-end">
            <div className="col-md-3">
              <label className="form-label small fw-semibold mb-1">PBO H2O Station</label>
              <select
                className="form-select form-select-sm mono"
                value={siteId}
                onChange={(e) => setSiteId(e.target.value)}
              >
                {pboSites.length > 0 ? (
                  pboSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} ({s.lat.toFixed(2)}, {s.lon.toFixed(2)})
                    </option>
                  ))
                ) : (
                  <option value="pbo_h2o:ctdm">pbo_h2o:ctdm</option>
                )}
              </select>
            </div>
            <div className="col-md-3">
              <label className="form-label small fw-semibold mb-1">LFMC Species</label>
              <select
                className="form-select form-select-sm"
                value={species}
                onChange={(e) => setSpecies(e.target.value)}
              >
                {SPECIES.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-2">
              <label className="form-label small fw-semibold mb-1">Max Distance (m)</label>
              <select
                className="form-select form-select-sm mono"
                value={maxDistanceM}
                onChange={(e) => setMaxDistanceM(Number(e.target.value))}
              >
                {[1000, 2000, 5000, 10000, 15000].map((m) => (
                  <option key={m} value={m}>
                    {m.toLocaleString()} m
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-2">
              <label className="form-label small fw-semibold mb-1">Max Window (h)</label>
              <select
                className="form-select form-select-sm mono"
                value={maxHours}
                onChange={(e) => setMaxHours(Number(e.target.value))}
              >
                {[12, 24, 48, 72].map((h) => (
                  <option key={h} value={h}>
                    ±{h} h
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-2">
              <button
                type="button"
                className="btn btn-sm btn-primary w-100 d-inline-flex align-items-center justify-content-center gap-1"
                disabled={loading}
                onClick={() =>
                  void runAnalysis({
                    site_id: siteId,
                    species,
                    max_distance_m: maxDistanceM,
                    max_hours: maxHours,
                    allow_unknown: allowUnknown,
                  })
                }
              >
                <Play size={14} />
                <span>{loading ? 'Running...' : 'Evaluate'}</span>
              </button>
            </div>
          </div>

          <div className="d-flex align-items-center gap-4 flex-wrap mt-3 small">
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allowUnknown}
                onChange={(e) => setAllowUnknown(e.target.checked)}
              />
              <span>
                <code>allow_unknown=true</code> (required for public archives lacking per-sample footprint/uncertainty metadata)
              </span>
            </label>
            {species === 'chamise' && (
              <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showRef79}
                  onChange={(e) => setShowRef79(e.target.checked)}
                />
                <span>Show 79% Chamise literature reference line (SoCal species-specific only)</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {isRelaxed && (
        <div className="alert alert-warning py-2 small d-flex align-items-center gap-2 mb-0">
          <AlertTriangle size={16} />
          <span>
            <strong>Exploratory comparison.</strong> Wider distances or incomplete metadata can bring different habitats into the same sample.
          </span>
        </div>
      )}

      {submitted && submitted !== current && (
        <div role="status" className="alert alert-info mb-0">Filters changed. Click Evaluate to update the results.</div>
      )}
      {submitted === current && error && <div className="alert alert-danger py-2 small mb-0">{error}</div>}

      {result && result.status === 'INSUFFICIENT_MATCHED_OBSERVATIONS' && (
        <div className="sci-card">
          <div className="sci-card-body text-center py-5">
            <div className="badge text-bg-secondary fs-6 mono mb-2">
              INSUFFICIENT_MATCHED_OBSERVATIONS
            </div>
            <p className="text-muted small mb-1">
              Matched daily pairs: <strong className="mono">{result.matched_count}</strong> (minimum required: 5) for{' '}
              <code>{result.site_id}</code> × <code>{result.species}</code> under current spatial-temporal policy.
            </p>
            <p className="text-muted small mb-0">
              Try the 2 km preset for ctdm and Chamise. The nearest field site is 1.87 km away.
            </p>
          </div>
        </div>
      )}

      {result && result.status === 'OK' && (
        <>
          {/* Summary KPI Row */}
          <div className="row g-3">
            <div className="col-6 col-xl-3">
              <div className="sci-card">
                <div className="sci-card-body">
                  <div className="metric-label">Matched Days</div>
                  <div className="metric-value">{result.matched_count}</div>
                  <div className="small text-muted mono">
                    latest: {result.latest_matched_sample?.slice(0, 10) || '—'}
                  </div>
                </div>
              </div>
            </div>
            <div className="col-6 col-xl-3">
              <div className="sci-card">
                <div className="sci-card-body">
                  <div className="metric-label">Overall Pearson r</div>
                  <div className="metric-value text-primary">{fmtNum(result.stats.pearson)}</div>
                  <div className="small text-muted mono">
                    95% CI [{fmtNum(result.stats.pearson_ci95?.[0])}, {fmtNum(result.stats.pearson_ci95?.[1])}]
                  </div>
                </div>
              </div>
            </div>
            <div className="col-6 col-xl-3">
              <div className="sci-card">
                <div className="sci-card-body">
                  <div className="metric-label">Monthly Anomaly r</div>
                  <div className="metric-value text-success">{fmtNum(result.anomalies.pearson)}</div>
                  <div className="small text-muted">Within-month variation (de-seasonalized)</div>
                </div>
              </div>
            </div>
            <div className="col-6 col-xl-3">
              <div className="sci-card">
                <div className="sci-card-body">
                  <div className="metric-label">In-Sample OLS Fit</div>
                  <div className="metric-value">R² = {fmtNum(result.stats.r_squared)}</div>
                  <div className="small text-muted mono">
                    RMSE {fmtNum(result.stats.rmse, 1)} pp · MAE {fmtNum(result.stats.mae, 1)} pp
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Charts */}
          <div className="row g-3">
            <div className="col-lg-5">
              <div className="sci-card h-100">
                <div className="sci-card-header">
                  <h3 className="h6 fw-bold mb-0">Matched Daily NMRI vs. Field LFMC (%)</h3>
                  <ModeBadge mode="historical" />
                </div>
                <div className="sci-card-body" style={{ height: 310 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        dataKey="indicator"
                        name="NMRI"
                        tick={{ fontSize: 11 }}
                        domain={['auto', 'auto']}
                      />
                      <YAxis
                        type="number"
                        dataKey="lfmc"
                        name="LFMC"
                        unit="%"
                        tick={{ fontSize: 11 }}
                        domain={['auto', 'auto']}
                      />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                      <Scatter
                        name={`${result.site_id} vs ${result.species}`}
                        data={result.matches}
                        fill="#0284c7"
                        fillOpacity={0.65}
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="col-lg-7">
              <div className="sci-card h-100">
                <div className="sci-card-header">
                  <h3 className="h6 fw-bold mb-0">Matched Historical Time Series ({result.matches.length} dates)</h3>
                  {species === 'chamise' && showRef79 && (
                    <span className="small text-warning-emphasis">
                      Dashed 79%: SoCal Chamise literature reference only (not universal danger threshold)
                    </span>
                  )}
                </div>
                <div className="sci-card-body" style={{ height: 310 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={result.matches}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="sample_date" tick={{ fontSize: 10 }} minTickGap={30} />
                      <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#0284c7" />
                      <YAxis yAxisId="right" orientation="right" unit="%" tick={{ fontSize: 11 }} stroke="#059669" />
                      <Tooltip />
                      <Legend />
                      {species === 'chamise' && showRef79 && (
                        <ReferenceLine
                          yAxisId="right"
                          y={79}
                          stroke="#d97706"
                          strokeDasharray="4 4"
                          label={{ value: '79% Chamise Ref', fill: '#b45309', fontSize: 10 }}
                        />
                      )}
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="indicator"
                        stroke="#0284c7"
                        strokeWidth={1.8}
                        dot={false}
                        name="PBO H2O NMRI"
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="lfmc"
                        stroke="#059669"
                        strokeWidth={1.8}
                        dot={false}
                        name="Dryad Field LFMC (%)"
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          {/* Seasonal / Anomaly / Lag Decomposition */}
          <div className="sci-card">
            <div className="sci-card-header">
              <h3 className="h6 fw-bold mb-0">Seasonal, Within-Month Anomaly &amp; Time-Lag Breakdown</h3>
              <span className="small text-muted">
                Positive lag (+7 d) means NMRI precedes field LFMC
              </span>
            </div>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                <thead className="table-light">
                  <tr>
                    <th>Subset</th>
                    <th>Pairs (n)</th>
                    <th>Status</th>
                    <th>Pearson r</th>
                    <th>95% CI</th>
                    <th>Spearman ρ</th>
                    <th>R²</th>
                    <th>MAE / RMSE</th>
                  </tr>
                </thead>
                <tbody>
                  <StatsRow label="Overall (Lag 0 d)" stats={result.stats} />
                  <StatsRow label="Monthly-Centered Anomalies" stats={result.anomalies} />
                  <StatsRow label="Winter (DJF)" stats={result.seasonal.DJF} />
                  <StatsRow label="Spring (MAM)" stats={result.seasonal.MAM} />
                  <StatsRow label="Summer (JJA)" stats={result.seasonal.JJA} />
                  <StatsRow label="Autumn (SON)" stats={result.seasonal.SON} />
                  <StatsRow label="Lag −7 days" stats={result.lags['-7']} />
                  <StatsRow label="Lag +7 days (NMRI leads)" stats={result.lags['7']} />
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
