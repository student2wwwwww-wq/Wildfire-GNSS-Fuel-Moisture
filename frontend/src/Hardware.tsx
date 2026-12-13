import { useEffect, useState } from 'react'
import { Car, CheckCircle2, Clock, Radio, ShieldCheck } from 'lucide-react'
import {
  fetchDevices,
  fetchGnssIr,
  fetchTransmissometry,
  fetchVehicleCapabilities,
  fetchVehicleSessions,
} from './api'
import { ModeBadge } from './components/ModeBadge'
import type { VehicleCapabilityRecord, VehicleSessionRecord } from './types'

export default function Hardware() {
  const [devices, setDevices] = useState<Record<string, unknown>[]>([])
  const [capabilities, setCapabilities] = useState<VehicleCapabilityRecord[]>([])
  const [sessions, setSessions] = useState<VehicleSessionRecord[]>([])
  const [counts, setCounts] = useState({ gnssT: 0, gnssIr: 0 })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      fetchDevices(),
      fetchVehicleCapabilities(),
      fetchVehicleSessions(20),
      fetchTransmissometry(20),
      fetchGnssIr(20),
    ])
      .then(([devs, caps, sess, gt, gir]) => {
        setDevices(devs)
        setCapabilities(caps)
        setSessions(sess)
        setCounts({ gnssT: gt.count, gnssIr: gir.count })
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load hardware status'))
  }, [])

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
          <h2 className="h4 fw-bold mb-0">How a parked car could become a sensor</h2>
          <ModeBadge mode="planned" />
        </div>
        <p className="text-muted small mb-0">
          Follow the dual UM980 reference experiment from antenna to archive. Field calibration and vehicle access are pending.
        </p>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {/* UM980 Pipeline Card */}
      <section className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <Radio size={18} color="#b45309" />
            <h3 className="h6 fw-bold mb-0">Dual UM980 receivers for GNSS transmissometry</h3>
          </div>
          <span className="badge text-bg-light border mono">
            Registered devices: {devices.length} · Live GNSS-T pairs: {counts.gnssT} · Fixed GNSS-IR arcs: {counts.gnssIr}
          </span>
        </div>
        <div className="sci-card-body">
          <div className="d-flex flex-wrap gap-2 mb-4">
            {[
              { step: '1. Dual UM980', desc: 'Open-sky Reference + Under-canopy Test (43×50 mm RHCP helical, GPS L1 C/A 1.57542 GHz)' },
              { step: '2. Raspberry Pi 4B', desc: '~15 s batch spooling, UTC sync, offline outbox retry (`scripts/gateway.py`)' },
              { step: '3. Immutable Archive', desc: 'Per-device Bearer auth + SHA-256 raw byte archive before parsing (`app/archive.py`)' },
              { step: '4. Same-PRN Matching', desc: 'Identical PRN, constellation, signal, frequency, and UTC tolerance (`app/transmission.py`)' },
              { step: '5. Calibration & QC', desc: 'A_raw = C/N0_ref − C/N0_test; A_corrected = A_raw − b0 − b_frame(az, el)' },
            ].map((item) => (
              <div key={item.step} className="pipeline-step">
                <div className="fw-bold small mb-1">{item.step}</div>
                <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                  {item.desc}
                </div>
              </div>
            ))}
          </div>

          <div className="row g-3">
            <div className="col-md-6">
              <div className="p-3 rounded border bg-light h-100">
                <div className="fw-bold small mb-2 d-flex align-items-center gap-1 text-success">
                  <CheckCircle2 size={15} />
                  <span>Backend Verified (Synthetic Tests Passing)</span>
                </div>
                <ul className="small text-muted mb-0 ps-3">
                  <li>Passive decoders for <code>OBSVMA</code>, <code>OBSVMB</code>, <code>SATELLITEA</code>, <code>RTCM3 MSM4–7</code>, <code>CSV</code>, and <code>JSONL</code> (no unverified serial commands).</li>
                  <li>Idempotent batch ingestion, conflict detection (<code>HTTP 409</code>), failed-batch preservation, and offline outbox retry.</li>
                  <li>Explicit QC flags: <code>NO_CALIBRATION</code>, <code>UNCALIBRATED_CHANNEL</code>, <code>MISSING_GEOMETRY</code>, <code>INVALID_GEOMETRY</code>, <code>MISSING_OR_AMBIGUOUS_FRAME</code>.</li>
                  <li>Strict separation between paired GNSS-T attenuation and stationary single-arc GNSS-IR (<code>planar-ls-v1</code>).</li>
                </ul>
              </div>
            </div>
            <div className="col-md-6">
              <div className="p-3 rounded border h-100" style={{ background: '#fffbeb', borderColor: '#fde68a' }}>
                <div className="fw-bold small mb-2 d-flex align-items-center gap-1 text-warning-emphasis">
                  <Clock size={15} />
                  <span>Pending Field &amp; Hardware Deliverables</span>
                </div>
                <ul className="small text-muted mb-0 ps-3">
                  <li>Real Raspberry Pi 4B receiver logs and exported UM980 firmware configuration.</li>
                  <li>Open-sky zero-baseline hardware offset <code>b0</code> (dB) measured with co-located antennas.</li>
                  <li>Empty-frame geometric background table <code>b_frame(azimuth, elevation)</code> before placing vegetation.</li>
                  <li>Firmware-verified binary <code>OBSVMB</code> numeric GPST/FINE header codes (if binary mode is enabled).</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Automotive GNSS Integration */}
      <section className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <Car size={18} color="#0284c7" />
            <h3 className="h6 fw-bold mb-0">Automotive GNSS Adapter &amp; Capability Classification</h3>
          </div>
          <span className="badge text-bg-light border mono">
            Registered vehicles: {capabilities.length} · Sessions: {sessions.length}
          </span>
        </div>
        <div className="sci-card-body">
          <div className="table-responsive mb-3">
            <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: '0.82rem' }}>
              <thead className="table-light">
                <tr>
                  <th>Capability Status</th>
                  <th>Minimum Verified Interface Evidence</th>
                  <th>Permitted Scientific Use</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="mono fw-bold text-success">RAW_OBSERVABLES</td>
                  <td>Documented interface exposing per-satellite PRN, constellation, signal, frequency, UTC time, and measured C/N₀ with documented units (e.g., Android Automotive <code>GnssMeasurement</code>)</td>
                  <td>Eligible for stationary 5/10/20-min crowdsourcing sessions; moving sessions never enter standard fixed-antenna GNSS-IR</td>
                </tr>
                <tr>
                  <td className="mono fw-bold text-warning-emphasis">PVT_ONLY</td>
                  <td>Documented navigation solution (<code>time</code>, <code>lat</code>, <code>lon</code>) without per-satellite signal observables</td>
                  <td>Session position context only; <strong>blocked (HTTP 422)</strong> from submitting satellite observables, GNSS-T, or NMRI</td>
                </tr>
                <tr>
                  <td className="mono fw-bold text-secondary">UNSUPPORTED</td>
                  <td>No verified OEM interface (OBD-II and browser Geolocation API alone do not expose raw satellite C/N₀)</td>
                  <td>Uploads blocked (<code>HTTP 403</code>); <code>UnverifiedVehicleAdapter</code> reports explicit <code>missing_requirements</code></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="small text-muted d-flex align-items-center gap-2">
            <ShieldCheck size={16} color="#059669" />
            <span>
              Privacy &amp; Consent Enforcement: Affirmative opt-in required per vehicle; pseudonymous device IDs only; no license plates or PII; precise coordinates omitted from public session summaries (<code>/api/v1/vehicles/sessions</code>).
            </span>
          </div>
        </div>
      </section>
    </div>
  )
}
