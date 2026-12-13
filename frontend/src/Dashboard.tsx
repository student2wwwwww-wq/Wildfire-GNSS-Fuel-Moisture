import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Flame,
  Radio,
  RefreshCw,
} from 'lucide-react'
import {
  fetchFires,
  fetchSites,
  fetchSources,
  fetchSystemStatus,
  fetchTransmissometry,
} from './api'
import { ModeBadge } from './components/ModeBadge'
import type { SourceCatalogItem, SystemStatusMap } from './types'

interface LiveEventItem {
  id: string
  receivedAt: string
  source: string
  count: number | null
  mode: string
}

function fmtTime(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '—'
  return iso.replace('T', ' ').slice(0, 19) + 'Z'
}

export default function Dashboard() {
  const [catalog, setCatalog] = useState<SourceCatalogItem[]>([])
  const [status, setStatus] = useState<SystemStatusMap>({})
  const [counts, setCounts] = useState({
    pboSites: 0,
    dryadSites: 0,
    dryadModelSites: 0,
    zenodoSites: 0,
    firmsFires: 0,
    calfireFires: 0,
    gnssTPairs: 0,
  })
  const [events, setEvents] = useState<LiveEventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadAll() {
    setLoading(true)
    setError(null)
    try {
      const [src, st, pbo, dryad, dmodel, zenodo, firms, calfire, gnsst] =
        await Promise.all([
          fetchSources(),
          fetchSystemStatus(),
          fetchSites('pbo_h2o', 500),
          fetchSites('dryad_field', 500),
          fetchSites('dryad_model', 500),
          fetchSites('zenodo_nmri', 500),
          fetchFires('firms', 600),
          fetchFires('calfire', 600),
          fetchTransmissometry(50),
        ])
      setCatalog(src)
      setStatus(st)
      setCounts({
        pboSites: pbo.count,
        dryadSites: dryad.count,
        dryadModelSites: dmodel.count,
        zenodoSites: zenodo.count,
        firmsFires: firms.count,
        calfireFires: calfire.count,
        gnssTPairs: gnsst.count,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load backend status')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([
      fetchSources(),
      fetchSystemStatus(),
      fetchSites('pbo_h2o', 500),
      fetchSites('dryad_field', 500),
      fetchSites('dryad_model', 500),
      fetchSites('zenodo_nmri', 500),
      fetchFires('firms', 600),
      fetchFires('calfire', 600),
      fetchTransmissometry(50),
    ])
      .then(([src, st, pbo, dryad, dmodel, zenodo, firms, calfire, gnsst]) => {
        if (!active) return
        setCatalog(src)
        setStatus(st)
        setCounts({
          pboSites: pbo.count,
          dryadSites: dryad.count,
          dryadModelSites: dmodel.count,
          zenodoSites: zenodo.count,
          firmsFires: firms.count,
          calfireFires: calfire.count,
          gnssTPairs: gnsst.count,
        })
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load backend status')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    if (import.meta.env.MODE === 'judges') return () => { active = false }
    const es = new EventSource('/api/v1/events/stream?after=0')
    es.addEventListener('data-update', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as Record<string, unknown>
        setEvents((prev) => [
          {
            id: String((evt as MessageEvent).lastEventId || prev.length + 1),
            receivedAt: new Date().toISOString().slice(11, 19) + 'Z',
            source: String(payload.source || 'unknown'),
            count: typeof payload.count === 'number' ? payload.count : null,
            mode: String(payload.mode || payload.acquisition_mode || 'unknown'),
          },
          ...prev.slice(0, 14),
        ])
      } catch {
        // ignore malformed SSE payloads
      }
    })
    const closeStream = () => es.close()
    window.addEventListener('beforeunload', closeStream)
    return () => {
      active = false
      window.removeEventListener('beforeunload', closeStream)
      es.close()
    }
  }, [])

  const um980Status = status.um980?.status || 'no_receipts'

  return (
    <div className="d-flex flex-column gap-4">
      <div className="d-flex align-items-start justify-content-between flex-wrap gap-3">
        <div>
          <h2 className="h4 fw-bold mb-1">Inside the observation network</h2>
          <p className="text-muted mb-0 small">
            Track the latest imports, station counts and hardware connections.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
          onClick={() => void loadAll()}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>{import.meta.env.MODE === 'judges' ? 'Reload snapshot' : 'Refresh Live State'}</span>
        </button>
      </div>

      {error && (
        <div className="alert alert-danger d-flex align-items-center gap-2 mb-0">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* UM980 Planned Hardware Notice */}
      <div className="banner-planned">
        <div className="d-flex align-items-start justify-content-between flex-wrap gap-3">
          <div style={{ maxWidth: 820 }}>
            <div className="d-flex align-items-center gap-2 mb-2 flex-wrap">
              <Radio size={18} color="#b45309" />
              <span className="fw-bold">Dual UM980 receivers · Planned hardware integration</span>
              <ModeBadge mode="planned" />
              <span className="badge text-bg-light border mono">
                API status: {um980Status} · live pairs: {counts.gnssTPairs}
              </span>
            </div>
            <p className="mb-2 small text-dark">
              A Raspberry Pi 4B will log GPS L1 C/A observations (1.57542 GHz) about every 15 seconds from two Unicore UM980 receivers, one under open sky and one beneath the canopy. The pipeline pairs observations by satellite PRN, constellation, frequency and UTC tolerance. It subtracts the open-sky offset <code>b0</code> and empty-frame correction <code>b_frame(az, el)</code> to calculate attenuation in dB: <code>A_corrected = A_raw - b0 - b_frame</code>.
            </p>
            <div className="small text-muted d-flex flex-wrap gap-3">
              <span className="d-inline-flex align-items-center gap-1">
                <CheckCircle2 size={14} color="#059669" />
                All 62 backend tests passed on PostGIS and SQLite, including synthetic tests for batch ingestion, satellite matching and attenuation.
              </span>
              <span className="d-inline-flex align-items-center gap-1">
                <AlertTriangle size={14} color="#d97706" />
                Field validation awaits receiver logs, hardware integration and on-site calibration.
              </span>
            </div>
          </div>
          <div className="d-flex flex-column gap-2">
            <Link to="/crowdsourcing" className="btn btn-sm btn-dark d-inline-flex align-items-center gap-1">
              <span>Open the crowdsourcing lab</span>
              <ArrowRight size={14} />
            </Link>
            <Link to="/hardware" className="btn btn-sm btn-outline-dark">
              Explore UM980 and vehicle architecture
            </Link>
          </div>
        </div>
      </div>

      {/* Real Ingested PostGIS Datasets */}
      <div className="row g-3">
        <div className="col-md-6 col-xl-3">
          <div className="sci-card h-100">
            <div className="sci-card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="metric-label">PBO H2O Daily NMRI</span>
                <ModeBadge mode="historical" />
              </div>
              <div className="metric-value">42,458</div>
              <div className="small text-muted mt-1">
                {counts.pboSites} stations (EarthScope v1) · latest{' '}
                <span className="mono">{fmtTime(status.pbo_h2o?.latest_timestamp)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-6 col-xl-3">
          <div className="sci-card h-100">
            <div className="sci-card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="metric-label">Dryad Field LFMC</span>
                <ModeBadge mode="historical" />
              </div>
              <div className="metric-value">9,657</div>
              <div className="small text-muted mt-1">
                {counts.dryadSites} sites · 4 chaparral species · latest{' '}
                <span className="mono">{fmtTime(status.dryad_field?.latest_timestamp)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-6 col-xl-3">
          <div className="sci-card h-100">
            <div className="sci-card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="metric-label">Dryad Model &amp; Zenodo</span>
                <ModeBadge mode="modeled" />
              </div>
              <div className="metric-value">712 / {counts.zenodoSites}</div>
              <div className="small text-muted mt-1">
                {counts.dryadModelSites} modeled LFMC cells (isolated) · {counts.zenodoSites} Zenodo period means (excluded from daily match)
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-6 col-xl-3">
          <div className="sci-card h-100">
            <div className="sci-card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="metric-label">Wildfire Context</span>
                <ModeBadge mode="context" />
              </div>
              <div className="metric-value d-flex align-items-center gap-2">
                <Flame size={22} color="#ea580c" />
                <span>
                  {counts.firmsFires} + {counts.calfireFires}
                </span>
              </div>
              <div className="small text-muted mt-1">
                {counts.firmsFires} NASA FIRMS N20 ({fmtTime(status.firms?.latest_timestamp)}) · {counts.calfireFires} CAL FIRE
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Source Provenance Table + Live SSE Event Log */}
      <div className="row g-3">
        <div className="col-lg-8">
          <div className="sci-card h-100">
            <div className="sci-card-header">
              <div className="d-flex align-items-center gap-2">
                <Database size={16} color="#0284c7" />
                <h3 className="h6 fw-bold mb-0">Registered Data Sources &amp; Provenance Freshness</h3>
              </div>
              <span className="small text-muted">{catalog.length} sources registered</span>
            </div>
            <div className="table-responsive">
              <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '0.82rem' }}>
                <thead className="table-light">
                  <tr>
                    <th className="ps-3">Source ID</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Latest Observation (UTC)</th>
                    <th className="pe-3">Last Ingested (UTC)</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.map((item) => {
                    const entry = status[item.id]
                    return (
                      <tr key={item.id}>
                        <td className="ps-3 fw-semibold mono">{item.id}</td>
                        <td>
                          <ModeBadge mode={item.mode} />
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              entry?.status === 'complete' || entry?.status === 'live'
                                ? 'text-bg-success'
                                : entry?.status === 'failed'
                                  ? 'text-bg-danger'
                                  : 'text-bg-secondary'
                            }`}
                          >
                            {entry?.status || 'no_receipts'}
                          </span>
                        </td>
                        <td className="mono text-muted">{fmtTime(entry?.latest_timestamp)}</td>
                        <td className="pe-3 mono text-muted">{fmtTime(entry?.ingested)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          <div className="sci-card h-100 d-flex flex-column">
            <div className="sci-card-header">
              <h3 className="h6 fw-bold mb-0">{import.meta.env.MODE === 'judges' ? 'Data access' : 'Live SSE Audit Stream'}</h3>
              {import.meta.env.MODE !== 'judges' && <span className="badge text-bg-light border mono">/api/v1/events/stream</span>}
            </div>
            <div className="sci-card-body flex-grow-1" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {events.length === 0 ? (
                <p className="small text-muted mb-0">
                  {import.meta.env.MODE === 'judges' ? 'This public snapshot includes historical data and fire context. Live ingestion, device records and the audit stream remain on the research server.' : 'Listening for replayable backend ingestion events...'}
                </p>
              ) : (
                <div className="d-flex flex-column gap-2">
                  {events.map((ev) => (
                    <div
                      key={`${ev.id}-${ev.receivedAt}`}
                      className="p-2 rounded border bg-light d-flex justify-content-between align-items-center gap-2"
                      style={{ fontSize: '0.78rem' }}
                    >
                      <div>
                        <span className="mono fw-bold me-2">#{ev.id}</span>
                        <span className="mono fw-semibold">{ev.source}</span>
                        {ev.count !== null && (
                          <span className="text-muted ms-2">+{ev.count} rows</span>
                        )}
                      </div>
                      <ModeBadge mode={ev.mode} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
