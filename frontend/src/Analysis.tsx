import { useEffect, useState } from 'react'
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
import { Link, useSearchParams } from 'react-router-dom'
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
  const [query] = useSearchParams()
  const [siteId, setSiteId] = useState(query.get('site') || 'pbo_h2o:ctdm')
  const [species, setSpecies] = useState('chamise')
  const [maxDistanceM, setMaxDistanceM] = useState(Number(query.get("radius")) || 2000)
  const [maxHours, setMaxHours] = useState(24)
  const [allowUnknown, setAllowUnknown] = useState(true)
  const [showRef79, setShowRef79] = useState(true)
  const [retry, setRetry] = useState(0)
  const key = JSON.stringify([siteId,species,maxDistanceM,maxHours,allowUnknown,retry])
  const [answer,setAnswer] = useState<{key:string;data?:CorrelationResponse;error?:string}>()
  const result = answer?.key === key ? answer.data : undefined
  const [siteError,setSiteError] = useState(false)

  useEffect(() => {
    let active = true
    fetchSites('pbo_h2o',200).then(res => {
      if (active) setPboSites(res.sites)
    }).catch(()=>{if(active)setSiteError(true)})
    return ()=>{active=false}
  },[])

  useEffect(()=>{
    let active = true
    const timer = window.setTimeout(()=>{
      fetchNmriLfmcCorrelation({site_id:siteId,species,max_distance_m:maxDistanceM,
        max_hours:maxHours,allow_unknown:allowUnknown})
        .then(data=>{if(active)setAnswer({key,data})})
        .catch(()=>{if(active)setAnswer({key,error:'Could not load this comparison.'})})
    },120)
    return ()=>{active=false;window.clearTimeout(timer)}
  },[siteId,species,maxDistanceM,maxHours,allowUnknown,key])

  const featured = siteId==='pbo_h2o:ctdm' && species==='chamise' && maxHours===24
  function preset(wide:boolean){
    setSiteId('pbo_h2o:ctdm')
    setSpecies('chamise')
    setMaxDistanceM(wide?2000:1000)
    setMaxHours(24)
    setAllowUnknown(wide)
  }
  return (
    <div className="d-flex flex-column gap-3">
      <div>
        <ModeBadge mode="historical" label="HISTORICAL STUDY" />
        <h2 className="h4 fw-bold mt-2">Do GNSS reflections track fuel moisture?</h2>
        <p>Compare a satellite reflection index (NMRI) with moisture measured in living foliage (LFMC). <Link to="/map">See the stations</Link></p>
      </div>
      <div className="sci-card p-3">
        <div className="study-switch">
          <button aria-pressed={featured && maxDistanceM===2000 && allowUnknown} onClick={()=>preset(true)}>
            <strong>2 km · Explore the data</strong>
            <span>CTDM + Chamise · Includes incomplete metadata</span>
          </button>
          <button aria-pressed={featured && maxDistanceM===1000 && !allowUnknown} onClick={()=>preset(false)}>
            <strong>1 km · Strict comparison</strong>
            <span>Same sites · Requires complete metadata</span>
          </button>
        </div>
        <details className="mt-3">
          <summary>Customize station, species and matching rules</summary>
          <div className="row g-3 mt-1">
            <div className="col-md-4">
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
          </div>

          <div className="d-flex align-items-center gap-4 flex-wrap mt-3 small">
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allowUnknown}
                onChange={(e) => setAllowUnknown(e.target.checked)}
              />
              <span>
                Include records with missing footprint or uncertainty details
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
        </details>
      </div>
      {siteError && <p role="alert">Station list unavailable. Refresh to retry.</p>}
      <div className="study-caption" aria-live="polite">
        <b>{siteId.split(':').at(-1)?.toUpperCase()} · {SPECIES.find(s=>s.id===species)?.label}</b>
        <span>{maxDistanceM/1000} km · ±{maxHours} h · {allowUnknown?'Incomplete metadata included':'Complete metadata only'}</span>
        {answer?.key!==key ? 'Updating…' : answer.error ? <button onClick={()=>setRetry(retry+1)}>{answer.error} Retry</button> : 'Updated automatically'}
      </div>
      {result?.status==='INSUFFICIENT_MATCHED_OBSERVATIONS' && (
        <section className="sci-card p-4">
          <h3>{result.matched_count} matched days</h3>
          {siteId==='pbo_h2o:ctdm' && species==='chamise' && maxDistanceM===1000 &&
            <p>The closest sampling site is 1.87 km away, outside the 1 km search radius.</p>}
          {!allowUnknown && <p>The public archive also lacks some metadata required by strict matching.</p>}
          <p>A correlation needs at least five matched days and variation in both measurements.</p>
          <button className="btn btn-primary" onClick={()=>preset(true)}>Show the 2 km Chamise example</button>
        </section>
      )}
      {result && result.status === 'OK' && (
        <>
          <div className="study-story">
            <strong>{result.matched_count} days of overlapping observations</strong>
            <span>{featured && maxDistanceM===2000 ? 'The sites are 1.87 km apart. The relationship weakens after removing monthly averages, so seasonality matters.' : 'Compare the overall correlation with the monthly anomalies below to check the influence of seasonality.'}</span>
          </div>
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
