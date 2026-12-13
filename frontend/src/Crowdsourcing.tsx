import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { AlertCircle, Car, Cpu, Play, Radio, Sparkles } from 'lucide-react'
import {
  runCrowdsourcingBenchmarkDemo,
  runCrowdsourcingSimulation,
} from './api'
import { ModeBadge } from './components/ModeBadge'
import type {
  BenchmarkDemoParams,
  BenchmarkDemoResponse,
  SimulationParams,
  SimulationResponse,
} from './types'

interface CellStats {
  station: number
  x: number
  y: number
  visits: number
  uniqueDevices: number
  repeats: number
}

const PRESETS: Array<{ label: string; params: Partial<SimulationParams> }> = [
  {
    label: 'Sparse Rural (10 cars · Uniform)',
    params: { devices: 10, visits_per_day: 2, days: 7, distribution: 'uniform', minutes: 10, stations: 25, repeat_probability: 0.2 },
  },
  {
    label: 'Suburban Commuters (35 cars · Clustered)',
    params: { devices: 35, visits_per_day: 2, days: 10, distribution: 'clustered', minutes: 10, stations: 36, repeat_probability: 0.45 },
  },
  {
    label: 'Dense Fleet (75 cars · 5-min Windows)',
    params: { devices: 75, visits_per_day: 3, days: 7, distribution: 'clustered', minutes: 5, stations: 49, repeat_probability: 0.35 },
  },
]

function heatColor(visits: number, maxVisits: number): { bg: string; fg: string } {
  if (visits === 0 || maxVisits === 0) return { bg: '#f1f5f9', fg: '#94a3b8' }
  const ratio = Math.min(1, visits / maxVisits)
  if (ratio < 0.25) return { bg: '#bae6fd', fg: '#0c4a6e' }
  if (ratio < 0.5) return { bg: '#38bdf8', fg: '#082f49' }
  if (ratio < 0.75) return { bg: '#0284c7', fg: '#ffffff' }
  return { bg: '#1e3a8a', fg: '#ffffff' }
}

export default function Crowdsourcing() {
  // Part A: Spatial-Temporal Crowdsourcing Coverage Simulator
  const [simParams, setSimParams] = useState<SimulationParams>({
    devices: 30,
    visits_per_day: 2,
    days: 10,
    distribution: 'clustered',
    minutes: 10,
    stations: 36,
    repeat_probability: 0.35,
    seed: 42,
  })
  const [simResult, setSimResult] = useState<SimulationResponse | null>(null)
  const [simLoading, setSimLoading] = useState(false)
  const [simError, setSimError] = useState<string | null>(null)
  const [selectedCell, setSelectedCell] = useState<number | null>(null)

  // Part B: 5/10/20-Min Short-Window Reconstruction MLP Benchmark
  const [demoParams, setDemoParams] = useState<BenchmarkDemoParams>({
    days: 8,
    midday_start_utc: 18,
    midday_end_utc: 20,
    b0_db: 1.4,
    frame_bias_db: 2.2,
    noise_db: 0.35,
    dropout_rate: 0.05,
    seed: 42,
  })
  const [demoResult, setDemoResult] = useState<BenchmarkDemoResponse | null>(null)
  const [demoLoading, setDemoLoading] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)
  const [activeWindow, setActiveWindow] = useState<'5' | '10' | '20'>('10')
  const [lastSim, setLastSim] = useState(simParams)
  const [lastDemo, setLastDemo] = useState(demoParams)

  const executeSimulation = useCallback(async (params: SimulationParams) => {
    setSimLoading(true)
    setSimError(null)
    try {
      const res = await runCrowdsourcingSimulation(params)
      setSimResult(res)
      setLastSim(params)
      setSelectedCell(null)
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Simulation request failed')
    } finally {
      setSimLoading(false)
    }
  }, [])

  const executeDemo = useCallback(async (params: BenchmarkDemoParams) => {
    setDemoLoading(true)
    setDemoError(null)
    try {
      const res = await runCrowdsourcingBenchmarkDemo(params)
      setDemoResult(res)
      setLastDemo(params)
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Benchmark request failed')
    } finally {
      setDemoLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    runCrowdsourcingSimulation(simParams)
      .then((res) => {
        if (active) {
          setSimResult(res)
          setLastSim(simParams)
        }
      })
      .catch((err) => {
        if (active) setSimError(err instanceof Error ? err.message : 'Simulation request failed')
      })
    runCrowdsourcingBenchmarkDemo(demoParams)
      .then((res) => {
        if (active) {
          setDemoResult(res)
          setLastDemo(demoParams)
        }
      })
      .catch((err) => {
        if (active) setDemoError(err instanceof Error ? err.message : 'Benchmark request failed')
      })
    return () => {
      active = false
    }
    // Initial seeded load once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const lattice = useMemo(() => {
    if (!simResult) return { side: 0, cells: [] as CellStats[], maxVisits: 0, visitedCount: 0 }
    const totalStations = simResult.config.stations
    const side = Math.ceil(Math.sqrt(totalStations))
    const byStation = new Map<number, { visits: number; devices: Set<number>; repeats: number }>()
    for (const obs of simResult.observations) {
      let cur = byStation.get(obs.station)
      if (!cur) {
        cur = { visits: 0, devices: new Set(), repeats: 0 }
        byStation.set(obs.station, cur)
      }
      cur.visits += 1
      cur.devices.add(obs.device)
      if (obs.repeat) cur.repeats += 1
    }
    const cells: CellStats[] = []
    let maxVisits = 0
    let visitedCount = 0
    for (let st = 0; st < totalStations; st++) {
      const entry = byStation.get(st)
      const visits = entry?.visits || 0
      if (visits > maxVisits) maxVisits = visits
      if (visits > 0) visitedCount += 1
      cells.push({
        station: st,
        x: st % side,
        y: Math.floor(st / side),
        visits,
        uniqueDevices: entry ? entry.devices.size : 0,
        repeats: entry?.repeats || 0,
      })
    }
    return { side, cells, maxVisits, visitedCount }
  }, [simResult])

  const dailySeries = useMemo(() => {
    if (!simResult) return []
    const byDate = new Map<string, { newVisits: number; repeatVisits: number; stations: Set<number> }>()
    for (const obs of simResult.observations) {
      let bucket = byDate.get(obs.date)
      if (!bucket) {
        bucket = { newVisits: 0, repeatVisits: 0, stations: new Set() }
        byDate.set(obs.date, bucket)
      }
      if (obs.repeat) bucket.repeatVisits += 1
      else bucket.newVisits += 1
      bucket.stations.add(obs.station)
    }
    const cumulative = new Set<number>()
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([_day, info], idx) => {
        for (const s of info.stations) cumulative.add(s)
        return {
          day: `D${idx + 1}`,
          newVisits: info.newVisits,
          repeatVisits: info.repeatVisits,
          cumulativeCoveragePct: Number(
            ((cumulative.size / simResult.config.stations) * 100).toFixed(1),
          ),
        }
      })
  }, [simResult])

  const comparisonBarData = useMemo(() => {
    if (!demoResult) return []
    return (['5', '10', '20'] as const).map((win) => {
      const ev = demoResult.evaluations[win]
      const cw = ev.common_windows
      return {
        window: `${win} min`,
        mlp_rmse: cw ? Number(cw.mlp.rmse.toFixed(3)) : null,
        geometry_rmse: cw ? Number(cw.geometry.rmse.toFixed(3)) : null,
        fixed_sector_rmse: cw ? Number(cw.fixed_sector.rmse.toFixed(3)) : null,
        mlp_mae: cw ? Number(cw.mlp.mae.toFixed(3)) : null,
        geometry_mae: cw ? Number(cw.geometry.mae.toFixed(3)) : null,
        fixed_sector_mae: cw ? Number(cw.fixed_sector.mae.toFixed(3)) : null,
      }
    })
  }, [demoResult])

  const activeEval = demoResult?.evaluations[activeWindow]
  const activeCell =
    selectedCell !== null ? lattice.cells.find((c) => c.station === selectedCell) || null : null

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
          <h2 className="h4 fw-bold mb-0">How far can a fleet reach?</h2>
          <ModeBadge mode="simulated" label="SIMULATED · SYNTHETIC DEMO" />
        </div>
        <p className="text-muted small mb-0">
          Change fleet size, parking time and travel patterns. Then compare how well short stops reconstruct a midday signal.
          {import.meta.env.MODE === 'judges' && ' Presets use cached Python results. Custom runs load Pyodide 0.27.7 and scikit-learn in your browser on first use. Model scores may vary across runtimes.'}
        </p>
      </div>

      {/* Mandatory Scientific Separation Notice */}
      <div className="banner-simulated d-flex align-items-start gap-2">
        <AlertCircle size={18} color="#9d174d" className="mt-1 flex-shrink-0" />
        <div className="small">
          <strong>Synthetic experiment · </strong>
          Simulated trips and receiver readings stay separate from the field archive.
        </div>
      </div>

      {/* SECTION 1: MULTI-VEHICLE SPATIAL COVERAGE SIMULATOR */}
      <section className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <Car size={18} color="#9d174d" />
            <h3 className="h6 fw-bold mb-0">
              1. Explore fleet coverage
            </h3>
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="btn btn-xs btn-outline-secondary py-1 px-2"
                style={{ fontSize: '0.73rem' }}
                onClick={() => {
                  const next = { ...simParams, ...preset.params }
                  setSimParams(next)
                  void executeSimulation(next)
                }}
              >
                {preset.label}
              </button>
            ))}
            <ModeBadge mode="simulated" />
          </div>
        </div>

        <div className="sci-card-body">
          <div className="row g-3 align-items-end mb-4">
            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Vehicles: <span className="mono">{simParams.devices}</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={5}
                max={120}
                step={5}
                value={simParams.devices}
                onChange={(e) => setSimParams({ ...simParams, devices: Number(e.target.value) })}
              />
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Visits / Day: <span className="mono">{simParams.visits_per_day}</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={1}
                max={6}
                step={1}
                value={simParams.visits_per_day}
                onChange={(e) => setSimParams({ ...simParams, visits_per_day: Number(e.target.value) })}
              />
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Days: <span className="mono">{simParams.days}</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={1}
                max={21}
                step={1}
                value={simParams.days}
                onChange={(e) => setSimParams({ ...simParams, days: Number(e.target.value) })}
              />
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Repeat Prob: <span className="mono">{Math.round(simParams.repeat_probability * 100)}%</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={0}
                max={0.95}
                step={0.05}
                value={simParams.repeat_probability}
                onChange={(e) => setSimParams({ ...simParams, repeat_probability: Number(e.target.value) })}
              />
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">Parking Window</label>
              <select
                className="form-select form-select-sm"
                value={simParams.minutes}
                onChange={(e) =>
                  setSimParams({ ...simParams, minutes: Number(e.target.value) as 5 | 10 | 20 })
                }
              >
                <option value={5}>5 minutes</option>
                <option value={10}>10 minutes</option>
                <option value={20}>20 minutes</option>
              </select>
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">Spatial Pattern</label>
              <select
                className="form-select form-select-sm"
                value={simParams.distribution}
                onChange={(e) =>
                  setSimParams({
                    ...simParams,
                    distribution: e.target.value as 'uniform' | 'clustered',
                  })
                }
              >
                <option value="clustered">Clustered (Gaussian core)</option>
                <option value="uniform">Uniform across lattice</option>
              </select>
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">Grid Stations</label>
              <select
                className="form-select form-select-sm"
                value={simParams.stations}
                onChange={(e) => setSimParams({ ...simParams, stations: Number(e.target.value) })}
              >
                {[16, 25, 36, 49, 64].map((n) => (
                  <option key={n} value={n}>
                    {n} ({Math.sqrt(n)}×{Math.sqrt(n)})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-6 col-md-3 col-xl-2">
              <label className="form-label small fw-semibold mb-1">Random Seed</label>
              <input
                type="number"
                className="form-control form-control-sm mono"
                value={simParams.seed}
                onChange={(e) => setSimParams({ ...simParams, seed: Number(e.target.value) || 0 })}
              />
            </div>

            <div className="col-12 col-md-6 col-xl-4">
              <button
                type="button"
                className="btn btn-sm btn-primary w-100 d-inline-flex align-items-center justify-content-center gap-2"
                onClick={() => void executeSimulation(simParams)}
                disabled={simLoading}
              >
                <Play size={14} />
                <span>{simLoading ? 'Running simulation...' : 'Run Crowdsourcing Simulation'}</span>
              </button>
            </div>
          </div>

          {simError && <div className="alert alert-danger py-2 small">{simError}</div>}

          {simResult && JSON.stringify(lastSim) !== JSON.stringify(simParams) && (
            <p role="status" className="alert alert-warning py-2">
              The charts show the previous simulation. {simLoading ? 'Running again…' : 'Click Run Crowdsourcing Simulation to apply your changes.'}
            </p>
          )}
          {simResult && (
            <>
              <div className="row g-3 mb-4">
                <div className="col-6 col-lg-3">
                  <div className="p-3 rounded border bg-light">
                    <div className="metric-label">Station Coverage</div>
                    <div className="metric-value text-primary">
                      {(simResult.station_coverage * 100).toFixed(1)}%
                    </div>
                    <div className="small text-muted">
                      {lattice.visitedCount} / {simResult.config.stations} grid stations visited
                    </div>
                  </div>
                </div>
                <div className="col-6 col-lg-3">
                  <div className="p-3 rounded border bg-light">
                    <div className="metric-label">Repeat-Visit Rate</div>
                    <div className="metric-value text-success">
                      {(simResult.repeat_visit_rate * 100).toFixed(1)}%
                    </div>
                    <div className="small text-muted">Same-vehicle revisits to prior cells</div>
                  </div>
                </div>
                <div className="col-6 col-lg-3">
                  <div className="p-3 rounded border bg-light">
                    <div className="metric-label">Simulated Parking Sessions</div>
                    <div className="metric-value">{simResult.observations.length.toLocaleString()}</div>
                    <div className="small text-muted">
                      {simResult.config.minutes}-min stationary windows · {simResult.config.distribution}
                    </div>
                  </div>
                </div>
                <div className="col-6 col-lg-3">
                  <div className="p-3 rounded border bg-light">
                    <div className="metric-label">Peak Cell Density</div>
                    <div className="metric-value">{lattice.maxVisits}</div>
                    <div className="small text-muted">Max visits on a single candidate station</div>
                  </div>
                </div>
              </div>

              <div className="row g-4 align-items-start">
                <div className="col-lg-5">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small fw-semibold">
                      Synthetic Candidate-Station Lattice ({lattice.side}×{lattice.side})
                    </span>
                    <span className="small text-muted">Click any cell to inspect</span>
                  </div>
                  <div
                    className="lattice-grid"
                    style={{ gridTemplateColumns: `repeat(${lattice.side}, minmax(0, 1fr))` }}
                  >
                    {lattice.cells.map((cell) => {
                      const colors = heatColor(cell.visits, lattice.maxVisits)
                      return (
                        <button
                          key={cell.station}
                          type="button"
                          className={`lattice-cell ${selectedCell === cell.station ? 'selected' : ''}`}
                          style={{ backgroundColor: colors.bg, color: colors.fg }}
                          onClick={() => setSelectedCell(cell.station)}
                          title={`Station #${cell.station} (${cell.x},${cell.y}): ${cell.visits} visits, ${cell.uniqueDevices} vehicles, ${cell.repeats} repeats`}
                        >
                          <span className="fw-bold">{cell.visits}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-2 small text-muted d-flex justify-content-between flex-wrap gap-2">
                    <span>0 visits (uncovered) → {lattice.maxVisits} visits (hotspot)</span>
                    {activeCell && (
                      <span className="mono text-dark fw-semibold">
                        Station #{activeCell.station} ({activeCell.x},{activeCell.y}): {activeCell.visits} visits · {activeCell.uniqueDevices} cars · {activeCell.repeats} repeats
                      </span>
                    )}
                  </div>
                </div>

                <div className="col-lg-7">
                  <div className="small fw-semibold mb-2">
                    Daily Visits (New vs. Repeat) &amp; Cumulative Spatial Coverage (%)
                  </div>
                  <div style={{ height: 320 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={dailySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                        <YAxis yAxisId="left" tick={{ fontSize: 12 }} />
                        <YAxis yAxisId="right" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Legend />
                        <Bar yAxisId="left" dataKey="newVisits" stackId="v" fill="#0ea5e9" name="First-Time Visits" />
                        <Bar yAxisId="left" dataKey="repeatVisits" stackId="v" fill="#10b981" name="Repeat Visits" />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="cumulativeCoveragePct"
                          stroke="#be185d"
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                          name="Cumulative Coverage (%)"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* SECTION 2: SHORT-WINDOW RECONSTRUCTION MLP BENCHMARK */}
      <section className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <Cpu size={18} color="#7c3aed" />
            <h3 className="h6 fw-bold mb-0">
              2. Short-Window Reconstruction Benchmark: Lightweight MLP vs. Statistical Baselines
            </h3>
          </div>
          <div className="d-flex align-items-center gap-2">
            <span className="badge text-bg-light border mono">Target: full_midday_corrected_db (dB)</span>
            <ModeBadge mode="simulated_benchmark" />
          </div>
        </div>

        <div className="sci-card-body">
          <div className="row g-3 align-items-end mb-4">
            <div className="col-6 col-md-4 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Synthetic Days: <span className="mono">{demoParams.days}</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={5}
                max={12}
                value={demoParams.days}
                onChange={(e) => setDemoParams({ ...demoParams, days: Number(e.target.value) })}
              />
            </div>
            <div className="col-6 col-md-4 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Open-Sky b0: <span className="mono">{demoParams.b0_db.toFixed(1)} dB</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={-3}
                max={3}
                step={0.2}
                value={demoParams.b0_db}
                onChange={(e) => setDemoParams({ ...demoParams, b0_db: Number(e.target.value) })}
              />
            </div>
            <div className="col-6 col-md-4 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Frame Bias: <span className="mono">{demoParams.frame_bias_db.toFixed(1)} dB</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={0}
                max={4.5}
                step={0.2}
                value={demoParams.frame_bias_db}
                onChange={(e) => setDemoParams({ ...demoParams, frame_bias_db: Number(e.target.value) })}
              />
            </div>
            <div className="col-6 col-md-4 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Noise σ: <span className="mono">{demoParams.noise_db.toFixed(2)} dB</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={0.1}
                max={1.2}
                step={0.05}
                value={demoParams.noise_db}
                onChange={(e) => setDemoParams({ ...demoParams, noise_db: Number(e.target.value) })}
              />
            </div>
            <div className="col-6 col-md-4 col-xl-2">
              <label className="form-label small fw-semibold mb-1">
                Epoch Dropout: <span className="mono">{Math.round(demoParams.dropout_rate * 100)}%</span>
              </label>
              <input
                type="range"
                className="form-range"
                min={0}
                max={0.25}
                step={0.05}
                value={demoParams.dropout_rate}
                onChange={(e) => setDemoParams({ ...demoParams, dropout_rate: Number(e.target.value) })}
              />
            </div>
            <div className="col-6 col-md-4 col-xl-2">
              <button
                type="button"
                className="btn btn-sm btn-dark w-100 d-inline-flex align-items-center justify-content-center gap-1"
                onClick={() => void executeDemo(demoParams)}
                disabled={demoLoading}
              >
                <Sparkles size={14} />
                <span>{demoLoading ? 'Training MLP...' : 'Re-run 5/10/20m MLP'}</span>
              </button>
            </div>
          </div>

          {demoError && <div className="alert alert-danger py-2 small">{demoError}</div>}

          {demoResult && JSON.stringify(lastDemo) !== JSON.stringify(demoParams) && (
            <p role="status" className="alert alert-warning py-2">
              The charts show the previous training run. {demoLoading ? 'Retraining…' : 'Click Re-run 5/10/20m MLP to apply your changes.'}
            </p>
          )}
          {demoResult && (
            <>
              {/* Row 1: UM980 Calibration Preview + 5/10/20-min RMSE Bar Chart */}
              <div className="row g-4 mb-4">
                <div className="col-lg-6">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small fw-semibold d-inline-flex align-items-center gap-1">
                      <Radio size={14} color="#d97706" />
                      <span>Synthetic UM980 Paired Attenuation: A_raw vs. A_corrected (dB)</span>
                    </span>
                    <ModeBadge mode="simulated_benchmark" label="SYNTHETIC UM980" />
                  </div>
                  <div style={{ height: 265 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={demoResult.sample_epochs.map((e) => ({
                          time: e.time.slice(11, 16),
                          raw_db: e.raw_db,
                          corrected_db: e.corrected_db,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                        <YAxis unit=" dB" tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="raw_db"
                          stroke="#f97316"
                          strokeDasharray="5 3"
                          strokeWidth={2}
                          dot={false}
                          name="A_raw = C/N0_ref − C/N0_test"
                        />
                        <Line
                          type="monotone"
                          dataKey="corrected_db"
                          stroke="#059669"
                          strokeWidth={2.5}
                          dot={false}
                          connectNulls={false}
                          name="A_corrected = A_raw − b0 − b_frame"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="col-lg-6">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <span className="small fw-semibold">
                      Cross-Day Held-Out RMSE (dB) on Common Windows (5 / 10 / 20 min)
                    </span>
                    <span className="small text-muted">Lower is better</span>
                  </div>
                  <div style={{ height: 265 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonBarData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="window" tick={{ fontSize: 12 }} />
                        <YAxis unit=" dB" tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="fixed_sector_rmse" fill="#f97316" name="Fixed-Sector Baseline" />
                        <Bar dataKey="geometry_rmse" fill="#0284c7" name="Geometry-Corrected Baseline" />
                        <Bar dataKey="mlp_rmse" fill="#7c3aed" name="Lightweight MLP (8-unit)" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Row 2: Metrics Table across 5 / 10 / 20 min */}
              <div className="table-responsive mb-4">
                <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: '0.8rem' }}>
                  <thead className="table-light">
                    <tr>
                      <th>Window</th>
                      <th>Train / Held-Out Dates</th>
                      <th>MLP MAE / RMSE (dB)</th>
                      <th>Geometry Baseline MAE / RMSE (dB)</th>
                      <th>Fixed-Sector MAE / RMSE (dB)</th>
                      <th>Valid Rate</th>
                      <th>Effective Rate</th>
                      <th>Sector Avail.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(['5', '10', '20'] as const).map((win) => {
                      const ev = demoResult.evaluations[win]
                      const cw = ev.common_windows
                      return (
                        <tr
                          key={win}
                          className={activeWindow === win ? 'table-primary' : ''}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setActiveWindow(win)}
                        >
                          <td className="fw-bold mono">{win} min</td>
                          <td className="mono">
                            {ev.training_dates?.length || 0}d train / {ev.testing_dates?.length || 0}d test
                          </td>
                          <td className="mono fw-semibold text-primary">
                            {cw
                              ? `${cw.mlp.mae.toFixed(3)} / ${cw.mlp.rmse.toFixed(3)}`
                              : ev.mlp
                                ? `${ev.mlp.mae.toFixed(3)} / ${ev.mlp.rmse.toFixed(3)}`
                                : '—'}
                          </td>
                          <td className="mono">
                            {cw
                              ? `${cw.geometry.mae.toFixed(3)} / ${cw.geometry.rmse.toFixed(3)}`
                              : ev.geometry
                                ? `${ev.geometry.mae.toFixed(3)} / ${ev.geometry.rmse.toFixed(3)}`
                                : '—'}
                          </td>
                          <td className="mono">
                            {cw
                              ? `${cw.fixed_sector.mae.toFixed(3)} / ${cw.fixed_sector.rmse.toFixed(3)}`
                              : '—'}
                          </td>
                          <td className="mono">{(ev.valid_rate * 100).toFixed(1)}%</td>
                          <td className="mono">{(ev.effective_rate * 100).toFixed(1)}%</td>
                          <td className="mono">
                            {ev.fixed_sector_rate !== undefined
                              ? `${(ev.fixed_sector_rate * 100).toFixed(1)}%`
                              : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Row 3: Held-Out Test Window Trajectory */}
              {activeEval?.test_series && activeEval.test_series.length > 0 && (
                <div>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                    <div className="small fw-semibold">
                      Held-Out Test Dates Reconstruction ({activeWindow}-Minute Windows · Chronological Split: Train{' '}
                      <span className="mono">
                        {activeEval.training_dates?.[0]}..{activeEval.training_dates?.[activeEval.training_dates.length - 1]}
                      </span>{' '}
                      → Test{' '}
                      <span className="mono">
                        {activeEval.testing_dates?.join(', ')}
                      </span>
                      )
                    </div>
                    <div className="btn-group btn-group-sm">
                      {(['5', '10', '20'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          className={`btn ${activeWindow === w ? 'btn-dark' : 'btn-outline-dark'}`}
                          onClick={() => setActiveWindow(w)}
                        >
                          {w} min
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ height: 280 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={activeEval.test_series.map((pt) => ({
                          label: pt.start.slice(5, 16).replace('T', ' '),
                          truth_db: Number(pt.truth_db.toFixed(3)),
                          mlp_db: Number(pt.mlp_db.toFixed(3)),
                          geometry_db: Number(pt.geometry_db.toFixed(3)),
                          fixed_sector_db:
                            pt.fixed_sector_db !== null ? Number(pt.fixed_sector_db.toFixed(3)) : null,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                        <YAxis unit=" dB" tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Line type="stepAfter" dataKey="truth_db" stroke="#0f172a" strokeWidth={2.5} dot={false} name="Target: Full-Midday Corrected dB" />
                        <Line type="monotone" dataKey="mlp_db" stroke="#7c3aed" strokeWidth={2.2} dot={{ r: 2 }} name="Lightweight MLP Prediction" />
                        <Line type="monotone" dataKey="geometry_db" stroke="#0284c7" strokeDasharray="4 2" strokeWidth={1.8} dot={false} name="Geometry-Corrected Baseline" />
                        <Line type="monotone" dataKey="fixed_sector_db" stroke="#f97316" strokeDasharray="2 2" strokeWidth={1.5} dot={false} connectNulls={false} name="Fixed-Sector Baseline" />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  )
}
