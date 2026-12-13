import { useEffect, useMemo, useState } from 'react'
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
} from 'react-leaflet'
import { AlertTriangle, Layers } from 'lucide-react'
import { fetchFires, fetchSites } from './api'
import { ModeBadge } from './components/ModeBadge'
import type { FireRecord, SiteRecord } from './types'

export default function GeospatialMap() {
  const [pboSites, setPboSites] = useState<SiteRecord[]>([])
  const [dryadSites, setDryadSites] = useState<SiteRecord[]>([])
  const [firmsFires, setFirmsFires] = useState<FireRecord[]>([])
  const [calfireFires, setCalfireFires] = useState<FireRecord[]>([])
  const [layers, setLayers] = useState({
    pbo: true,
    dryad: true,
    firms: true,
    calfire: false,
    closestLink: true,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      fetchSites('pbo_h2o', 500),
      fetchSites('dryad_field', 500),
      fetchFires('firms', 600),
      fetchFires('calfire', 600),
    ])
      .then(([pbo, dryad, firms, calfire]) => {
        if (!active) return
        setPboSites(pbo.sites)
        setDryadSites(dryad.sites)
        setFirmsFires(firms.records.filter((r) => r.quality))
        setCalfireFires(calfire.records.filter((r) => r.quality))
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load geospatial layers')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const closestPair = useMemo(() => {
    const ctdm = pboSites.find((s) => s.id === 'pbo_h2o:ctdm')
    const bitter = dryadSites.find((s) => s.id.startsWith('dryad_field:bitter_canyon_castaic'))
    if (!ctdm || !bitter) return null
    return { ctdm, bitter }
  }, [pboSites, dryadSites])

  return (
    <div className="d-flex flex-column gap-3">
      <div>
        <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
          <h2 className="h4 fw-bold mb-0">Where are the monitoring gaps?</h2>
          <ModeBadge mode="historical" label="HISTORICAL STATIONS" />
          <ModeBadge mode="context" />
        </div>
        <p className="text-muted small mb-0">
          Toggle fuel sampling sites, GNSS stations and fire reports to see where monitoring networks overlap.
        </p>
      </div>

      {error && (
        <div className="alert alert-danger py-2 small d-flex align-items-center gap-2 mb-0">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <Layers size={16} color="#0284c7" />
            <span className="fw-bold small">Map Layers</span>
          </div>
          <div className="d-flex align-items-center gap-3 flex-wrap small">
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.pbo}
                onChange={(e) => setLayers({ ...layers, pbo: e.target.checked })}
              />
              <span style={{ color: '#0284c7', fontWeight: 700 }}>●</span>
              <span>PBO H2O NMRI ({pboSites.length})</span>
            </label>
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.dryad}
                onChange={(e) => setLayers({ ...layers, dryad: e.target.checked })}
              />
              <span style={{ color: '#059669', fontWeight: 700 }}>●</span>
              <span>Dryad LFMC Field ({dryadSites.length})</span>
            </label>
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.firms}
                onChange={(e) => setLayers({ ...layers, firms: e.target.checked })}
              />
              <span style={{ color: '#dc2626', fontWeight: 700 }}>●</span>
              <span>NASA FIRMS N20 ({firmsFires.length})</span>
            </label>
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.calfire}
                onChange={(e) => setLayers({ ...layers, calfire: e.target.checked })}
              />
              <span style={{ color: '#d97706', fontWeight: 700 }}>●</span>
              <span>CAL FIRE Context ({calfireFires.length})</span>
            </label>
            {closestPair && (
              <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={layers.closestLink}
                  onChange={(e) => setLayers({ ...layers, closestLink: e.target.checked })}
                />
                <span>Nearest Pair (ctdm ↔ bitter_canyon · 1.87 km)</span>
              </label>
            )}
          </div>
        </div>

        <div className="sci-card-body p-2">
          {loading ? (
            <div className="p-5 text-center text-muted small">Loading WGS84 layers from PostGIS...</div>
          ) : (
            <div className="map-container">
              <MapContainer
                center={[34.75, -119.6]}
                zoom={8}
                scrollWheelZoom
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  attribution="&copy; OpenStreetMap contributors"
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                {layers.closestLink && closestPair && (
                  <Polyline
                    positions={[
                      [closestPair.ctdm.lat, closestPair.ctdm.lon],
                      [closestPair.bitter.lat, closestPair.bitter.lon],
                    ]}
                    pathOptions={{ color: '#7c3aed', weight: 3, dashArray: '6 5' }}
                  >
                    <Popup>
                      <strong>Closest PBO H2O ↔ Dryad LFMC Pair</strong>
                      <br />
                      <code>pbo_h2o:ctdm</code> ↔ <code>bitter_canyon_castaic</code>
                      <br />
                      PostGIS geography distance: <strong>1,869.96 m</strong> (1.87 km)
                      <br />
                      <em>Exceeds default 1,000 m strict threshold; exploratory 2 km only.</em>
                    </Popup>
                  </Polyline>
                )}

                {layers.pbo &&
                  pboSites.map((s) => (
                    <CircleMarker
                      key={s.id}
                      center={[s.lat, s.lon]}
                      radius={7}
                      pathOptions={{ color: '#0369a1', fillColor: '#0ea5e9', fillOpacity: 0.85, weight: 2 }}
                    >
                      <Popup>
                        <div className="small">
                          <strong>{s.id}</strong>
                          <div>Category: Historical PBO H2O GNSS-IR NMRI</div>
                          <div className="mono">
                            {s.lat.toFixed(5)}, {s.lon.toFixed(5)}
                          </div>
                        </div>
                      </Popup>
                    </CircleMarker>
                  ))}

                {layers.dryad &&
                  dryadSites.map((s) => (
                    <CircleMarker
                      key={s.id}
                      center={[s.lat, s.lon]}
                      radius={6}
                      pathOptions={{ color: '#065f46', fillColor: '#10b981', fillOpacity: 0.85, weight: 2 }}
                    >
                      <Popup>
                        <div className="small">
                          <strong>{s.id.split(':')[1]}</strong>
                          <div>Category: Historical Dryad Field LFMC</div>
                          <div className="mono">
                            {s.lat.toFixed(5)}, {s.lon.toFixed(5)}
                          </div>
                        </div>
                      </Popup>
                    </CircleMarker>
                  ))}

                {layers.firms &&
                  firmsFires.map((f) => (
                    <CircleMarker
                      key={f.id}
                      center={[f.lat, f.lon]}
                      radius={5}
                      pathOptions={{ color: '#991b1b', fillColor: '#ef4444', fillOpacity: 0.75, weight: 1.5 }}
                    >
                      <Popup>
                        <div className="small">
                          <strong>NASA FIRMS VIIRS N20 Hotspot</strong>
                          <div>Category: Wildfire Context (not LFMC ground truth)</div>
                          <div className="mono">Acq: {f.time}</div>
                          <div>
                            Confidence: <code>{String(f.metadata?.confidence ?? 'n/a')}</code>
                          </div>
                          <div className="mono">
                            {f.lat.toFixed(4)}, {f.lon.toFixed(4)}
                          </div>
                        </div>
                      </Popup>
                    </CircleMarker>
                  ))}

                {layers.calfire &&
                  calfireFires.map((f) => (
                    <CircleMarker
                      key={f.id}
                      center={[f.lat, f.lon]}
                      radius={4}
                      pathOptions={{ color: '#92400e', fillColor: '#f59e0b', fillOpacity: 0.6, weight: 1 }}
                    >
                      <Popup>
                        <div className="small">
                          <strong>{String(f.metadata?.name || 'CAL FIRE Wildfire')}</strong>
                          <div>Category: CAL FIRE Context Incident</div>
                          <div className="mono">Started: {f.time}</div>
                          <div className="mono">
                            {f.lat.toFixed(4)}, {f.lon.toFixed(4)}
                          </div>
                        </div>
                      </Popup>
                    </CircleMarker>
                  ))}
              </MapContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
