// Interactive U.S. Campaign & Procedural Region Generator Modal.
// Lets players pick any of the 5 iconic U.S. landform levels OR click anywhere
// on the continental United States (or press Random Region) to synthesize a
// deterministic simulation map using the unified procedural algorithm.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Compass, Dices, Flame, MapPin, Mountain, Play, Sparkles, X } from 'lucide-react'
import type { ScenarioId } from '../models/types.ts'
import type { FireRecord } from '../../types.ts'
import { fetchLiveFireContext } from '../../liveContext.ts'
import {
  LANDFORM_LABELS,
  classifyUsCoordinate,
  coordinateToSeed,
} from '../engine/RegionGenerator.ts'
import { clusterLiveFirmsHotspots } from '../engine/firmsProjection.ts'
import { CAMPAIGN_LEVELS } from '../scenarios/presets.ts'
import type { PlayerProgress } from '../storage/progressStore.ts'

interface UsRegionSelectorModalProps {
  currentScenarioId: ScenarioId
  currentLat: number
  currentLon: number
  progress: PlayerProgress
  onSelectLevel: (scenarioId: ScenarioId) => void
  onGenerateCustomRegion: (lat: number, lon: number) => void
  onClose: () => void
}

// Simple equirectangular projection for contiguous U.S. schematic map (640 x 360)
const US_W = 640
const US_H = 360
const US_MIN_LON = -125.5
const US_MAX_LON = -66.5
const US_MIN_LAT = 24.5
const US_MAX_LAT = 49.5

function geoToUsSvg(lat: number, lon: number): { x: number; y: number } {
  const x = ((lon - US_MIN_LON) / (US_MAX_LON - US_MIN_LON)) * US_W
  const y = ((US_MAX_LAT - lat) / (US_MAX_LAT - US_MIN_LAT)) * US_H
  return { x, y }
}

function usSvgToGeo(x: number, y: number): { lat: number; lon: number } {
  const lon = US_MIN_LON + (x / US_W) * (US_MAX_LON - US_MIN_LON)
  const lat = US_MAX_LAT - (y / US_H) * (US_MAX_LAT - US_MIN_LAT)
  return {
    lat: Number(Math.max(26.0, Math.min(48.6, lat)).toFixed(3)),
    lon: Number(Math.max(-124.2, Math.min(-68.5, lon)).toFixed(3)),
  }
}

// Stylized original continental U.S. silhouette polygon (not copied from any third-party map)
const US_SILHOUETTE_PATH =
  'M 22 44 L 84 36 L 154 34 L 245 34 L 332 38 L 392 55 L 438 86 L 494 94 L 548 80 L 586 44 L 616 64 L 604 114 L 568 158 L 542 204 L 516 254 L 498 318 L 482 324 L 468 276 L 424 274 L 382 288 L 352 290 L 318 332 L 296 322 L 264 282 L 214 276 L 156 266 L 116 246 L 78 228 L 46 184 L 24 128 Z'

// Iconic random wildfire-region presets for one-click "Random U.S. Region"
const RANDOM_US_CORRIDORS: Array<{ lat: number; lon: number; label: string }> = [
  { lat: 41.31, lon: -122.31, label: 'Mount Shasta Timberlands, CA' },
  { lat: 44.42, lon: -110.58, label: 'Yellowstone Plateau, WY' },
  { lat: 46.87, lon: -113.99, label: 'Bitterroot Canyons, MT' },
  { lat: 35.69, lon: -105.94, label: 'Sangre de Cristo Foothills, NM' },
  { lat: 44.06, lon: -121.31, label: 'Deschutes Rain Shadow, OR' },
  { lat: 37.87, lon: -119.54, label: 'Yosemite Granite Rim, CA' },
  { lat: 35.59, lon: -82.55, label: 'Blue Ridge Foothills, NC' },
  { lat: 30.27, lon: -98.12, label: 'Texas Hill Country, TX' },
  { lat: 38.49, lon: -107.88, label: 'Uncompahgre Plateau, CO' },
  { lat: 47.75, lon: -120.74, label: 'Wenatchee Cascades, WA' },
  { lat: 32.44, lon: -110.79, label: 'Santa Catalina Sky Island, AZ' },
  { lat: 39.84, lon: -74.62, label: 'New Jersey Pine Barrens, NJ' },
]

export function UsRegionSelectorModal({
  currentScenarioId,
  currentLat,
  currentLon,
  progress,
  onSelectLevel,
  onGenerateCustomRegion,
  onClose,
}: UsRegionSelectorModalProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [pickedCoord, setPickedCoord] = useState<{ lat: number; lon: number }>({
    lat: currentLat,
    lon: currentLon,
  })
  const [liveHotspots, setLiveHotspots] = useState<FireRecord[]>([])
  const [liveFetchedAt, setLiveFetchedAt] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchLiveFireContext(false).then((ctx) => {
      if (!active || !ctx) return
      setLiveHotspots(ctx.firmsUs.length > 0 ? ctx.firmsUs : ctx.firmsCa)
      setLiveFetchedAt(ctx.fetchedAt)
    })
    return () => {
      active = false
    }
  }, [])

  const preview = useMemo(() => {
    const info = classifyUsCoordinate(pickedCoord.lat, pickedCoord.lon)
    const seed = coordinateToSeed(pickedCoord.lat, pickedCoord.lon)
    return { ...info, seed }
  }, [pickedCoord])

  const liveClusters = useMemo(
    () => clusterLiveFirmsHotspots(liveHotspots, 6),
    [liveHotspots],
  )

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * US_W
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * US_H
    setPickedCoord(usSvgToGeo(x, y))
  }

  const handleRandomPick = () => {
    // Mix curated corridors + continuous random continental coordinates
    if (Math.random() < 0.65) {
      const pick = RANDOM_US_CORRIDORS[Math.floor(Math.random() * RANDOM_US_CORRIDORS.length)]
      setPickedCoord({
        lat: Number((pick.lat + (Math.random() - 0.5) * 0.4).toFixed(3)),
        lon: Number((pick.lon + (Math.random() - 0.5) * 0.5).toFixed(3)),
      })
    } else {
      const lat = Number((31.2 + Math.random() * 15.8).toFixed(3))
      const lon = Number((-123.4 + Math.random() * 44.0).toFixed(3))
      setPickedCoord({ lat, lon })
    }
  }

  const pinPos = geoToUsSvg(pickedCoord.lat, pickedCoord.lon)

  return (
    <div
      className="fw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Select U.S. Campaign Level or Generate Custom U.S. Region"
    >
      <div className="fw-modal" style={{ maxWidth: 880 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 750, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#427465' }}>
              U.S. LANDFORM CAMPAIGN &amp; PROCEDURAL TERRAIN GENERATOR
            </div>
            <h2 style={{ margin: '2px 0 4px', fontSize: 21, fontWeight: 780 }}>
              Choose a Level (1–5) or Click Anywhere on the U.S. Map
            </h2>
            <p style={{ margin: 0, fontSize: 12.5, color: '#475e5a' }}>
              One deterministic algorithm converts any U.S. coordinate into a playable elevation field, biome canopy, road graph, fixed stations, and synthetic moisture anomaly field.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close region selector"
            onClick={onClose}
            style={{ background: 'none', border: 0, cursor: 'pointer', color: '#475e5a', padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        {/* 5 Curated U.S. Campaign Levels */}
        <section style={{ marginTop: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 750, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#123B32', marginBottom: 7 }}>
            <Mountain size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
            5 Real U.S. Landform Campaign Levels
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(154px, 1fr))', gap: 7 }}>
            {CAMPAIGN_LEVELS.map((lvl) => {
              const active = lvl.id === currentScenarioId
              const rec = progress.scenarios[lvl.id]
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => onSelectLevel(lvl.id)}
                  style={{
                    textAlign: 'left',
                    border: active ? '2px solid #FF703D' : '1px solid #cbd7cf',
                    background: active ? '#fff4ee' : '#fff',
                    borderRadius: 11,
                    padding: '8px 10px',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                    <span
                      style={{
                        background: active ? '#FF703D' : '#123B32',
                        color: active ? '#142B2B' : '#8EE5B6',
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: '1px 7px',
                        borderRadius: 999,
                      }}
                    >
                      LV {lvl.levelNumber} · {lvl.stateCode}
                    </span>
                    {rec && (
                      <span style={{ fontSize: 10.5, fontFamily: 'ui-monospace, monospace', fontWeight: 700, color: '#166534' }}>
                        {rec.bestRating} ({rec.bestScore})
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 750, color: '#142B2B', lineHeight: 1.25 }}>
                    {lvl.regionName}
                  </div>
                  <div style={{ fontSize: 10.5, color: '#516964', marginTop: 3 }}>
                    {LANDFORM_LABELS[lvl.landform]}
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* Interactive Click-Anywhere U.S. Map + Deterministic Algorithm Preview */}
        <section
          style={{
            marginTop: 14,
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.45fr) minmax(240px, 1fr)',
            gap: 12,
            alignItems: 'stretch',
          }}
          className="fw-us-grid"
        >
          <div
            style={{
              background: '#16353A',
              borderRadius: 12,
              padding: 10,
              border: '1px solid #2b545a',
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#a7e2c8', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                <Compass size={12} style={{ marginRight: 5, verticalAlign: '-1px' }} />
                Click anywhere on U.S. map
                {liveHotspots.length > 0 && (
                  <span style={{ color: '#ff9b74', marginLeft: 8 }}>
                    <Flame size={11} style={{ marginRight: 2, verticalAlign: '-1px' }} />
                    LIVE FIRMS: {liveHotspots.length.toLocaleString()} (24h
                    {liveFetchedAt ? ` · ${liveFetchedAt.slice(11, 16)}Z` : ''})
                  </span>
                )}
              </span>
              <button
                type="button"
                className="fw-mini-btn"
                onClick={handleRandomPick}
                style={{ background: '#FF703D', color: '#142B2B', borderColor: '#FF703D' }}
              >
                <Dices size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                Random U.S. Region
              </button>
            </div>

            <svg
              ref={svgRef}
              viewBox={`0 0 ${US_W} ${US_H}`}
              onClick={handleMapClick}
              style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair', borderRadius: 8, background: '#1C4859' }}
              role="application"
              aria-label="Interactive contiguous United States biome map"
            >
              {/* Subtle lat/lon graticule */}
              {[90, 180, 270].map((gy) => (
                <line key={gy} x1="0" y1={gy} x2={US_W} y2={gy} stroke="#88C9DF" strokeOpacity="0.16" strokeDasharray="4 4" />
              ))}
              {[128, 256, 384, 512].map((gx) => (
                <line key={gx} x1={gx} y1="0" x2={gx} y2={US_H} stroke="#88C9DF" strokeOpacity="0.16" strokeDasharray="4 4" />
              ))}

              {/* Continental US Landmass */}
              <path d={US_SILHOUETTE_PATH} fill="#467261" stroke="#B7DFC8" strokeWidth="2.2" />

              {/* Physiographic biome zone tints */}
              <ellipse cx="75" cy="90" rx="52" ry="42" fill="#2B7A5E" opacity="0.55" pointerEvents="none" />
              <ellipse cx="90" cy="185" rx="45" ry="54" fill="#A69C5E" opacity="0.45" pointerEvents="none" />
              <ellipse cx="205" cy="135" rx="68" ry="62" fill="#8C7B6B" opacity="0.45" pointerEvents="none" />
              <ellipse cx="185" cy="235" rx="65" ry="38" fill="#C97C4B" opacity="0.5" pointerEvents="none" />
              <ellipse cx="475" cy="185" rx="80" ry="68" fill="#3B825B" opacity="0.48" pointerEvents="none" />

              {/* Regional labels */}
              <g fill="#E2F4EA" opacity="0.72" fontSize="9.5" fontWeight="700" letterSpacing="1.4" pointerEvents="none">
                <text x="36" y="78">CASCADES</text>
                <text x="58" y="168">SIERRA / CA</text>
                <text x="172" y="132">ROCKIES</text>
                <text x="148" y="238">SKY ISLANDS</text>
                <text x="305" y="195">PLAINS</text>
                <text x="442" y="182">APPALACHIANS</text>
              </g>

              {/* Live NASA FIRMS 24h VIIRS NOAA-20 Thermal Hotspot Overlay (context only) */}
              {liveHotspots.length > 0 && (
                <g pointerEvents="none">
                  {liveHotspots
                    .filter((_, idx) => idx % Math.max(1, Math.floor(liveHotspots.length / 450)) === 0)
                    .map((h) => {
                      const pt = geoToUsSvg(h.lat, h.lon)
                      return (
                        <circle
                          key={`lf_${h.id}`}
                          cx={pt.x.toFixed(1)}
                          cy={pt.y.toFixed(1)}
                          r="2.3"
                          fill="#FF4D2E"
                          fillOpacity="0.72"
                        />
                      )
                    })}
                </g>
              )}

              {/* Clickable Top Live FIRMS 24h Hotspot Clusters (Context Only) */}
              {liveClusters.map((cl) => {
                const pt = geoToUsSvg(cl.lat, cl.lon)
                return (
                  <g
                    key={cl.id}
                    transform={`translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`}
                    style={{ cursor: 'pointer' }}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      setPickedCoord({ lat: cl.lat, lon: cl.lon })
                    }}
                  >
                    <title>
                      {`LIVE FIRMS 24h Context: ${cl.regionLabel}, ${cl.stateCode} (${cl.count} hotspots, max FRP ${cl.maxFrp} MW)`}
                    </title>
                    <circle r="10" fill="#EF4444" fillOpacity="0.22" stroke="#FCA5A5" strokeWidth="1.4" />
                    <circle r="4.2" fill="#EF4444" stroke="#FFF7ED" strokeWidth="1.2" />
                  </g>
                )
              })}

              {/* 5 Campaign Level Markers */}
              {CAMPAIGN_LEVELS.map((lvl) => {
                const pt = geoToUsSvg(lvl.centerLat, lvl.centerLon)
                return (
                  <g
                    key={lvl.id}
                    transform={`translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`}
                    style={{ cursor: 'pointer' }}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      setPickedCoord({ lat: lvl.centerLat, lon: lvl.centerLon })
                    }}
                  >
                    <circle r="11" fill="#123B32" stroke="#F6F3EB" strokeWidth="1.8" />
                    <text y="3.5" textAnchor="middle" fill="#8EE5B6" fontSize="10" fontWeight="800">
                      {lvl.levelNumber}
                    </text>
                  </g>
                )
              })}

              {/* User Clicked / Random Target Crosshair */}
              <g transform={`translate(${pinPos.x.toFixed(1)} ${pinPos.y.toFixed(1)})`} pointerEvents="none">
                <circle r="18" fill="#FF703D" fillOpacity="0.22" stroke="#FF703D" strokeWidth="2" />
                <circle r="5.5" fill="#FF703D" stroke="#F6F3EB" strokeWidth="1.8" />
              </g>
            </svg>

            {/* Quick-Jump Live NASA FIRMS Hotspot Corridors */}
            {liveClusters.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 5, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#ffad8c', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    <Flame size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                    Jump to Live NASA FIRMS 24h Context Corridor (Simulated GNSS Overlay)
                  </span>
                  <span className="fw-prov-pill live">LIVE CONTEXT ONLY</span>
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {liveClusters.map((cl) => (
                    <button
                      key={cl.id}
                      type="button"
                      onClick={() => setPickedCoord({ lat: cl.lat, lon: cl.lon })}
                      style={{
                        border: '1px solid rgba(252, 165, 165, 0.35)',
                        background: 'rgba(185, 28, 28, 0.28)',
                        color: '#ffe4dc',
                        borderRadius: 999,
                        padding: '3px 8px',
                        fontSize: 10.5,
                        fontWeight: 650,
                        cursor: 'pointer',
                      }}
                      title={`Select ${cl.lat}°N, ${Math.abs(cl.lon)}°W (${cl.count} VIIRS detections, max FRP ${cl.maxFrp} MW)`}
                    >
                      {cl.stateCode} · {cl.count} pts{cl.maxFrp > 0 ? ` (${Math.round(cl.maxFrp)} MW)` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Deterministic Algorithm Output Preview Card */}
          <div
            style={{
              background: '#fff',
              border: '1px solid #d5ded7',
              borderRadius: 12,
              padding: '12px 13px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: '#427465', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                <Sparkles size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                Deterministic Generator Preview
              </div>
              <h3 style={{ margin: '4px 0 2px', fontSize: 16, fontWeight: 760, color: '#142B2B' }}>
                <MapPin size={14} style={{ marginRight: 4, verticalAlign: '-2px', color: '#FF703D' }} />
                {preview.name}, {preview.stateCode}
              </h3>
              <div style={{ fontSize: 12, fontFamily: 'ui-monospace, monospace', color: '#2b5850' }}>
                {pickedCoord.lat.toFixed(3)}°N, {Math.abs(pickedCoord.lon).toFixed(3)}°W · Seed #{preview.seed}
              </div>

              <div
                style={{
                  marginTop: 10,
                  padding: '8px 10px',
                  borderRadius: 9,
                  background: '#f3f7f3',
                  fontSize: 11.5,
                  lineHeight: 1.45,
                  color: '#2c4a45',
                }}
              >
                <div>
                  <strong>Landform Model:</strong> {LANDFORM_LABELS[preview.landform]}
                </div>
                <div style={{ marginTop: 4 }}>{preview.climateNote}</div>
              </div>

              <div
                style={{
                  marginTop: 9,
                  fontSize: 10.5,
                  color: '#526a65',
                  fontFamily: 'ui-monospace, monospace',
                  lineHeight: 1.45,
                }}
              >
                Fixed Pipeline: (Lat, Lon) → Hash Seed → Tectonic Relief &amp; Water → Biome Canopy → MST Road Graph → 3 Blind-Spot Anomalies
              </div>
            </div>

            <button
              type="button"
              className="fw-field-btn"
              style={{ marginTop: 0, background: '#123B32', color: '#F6F3EB' }}
              onClick={() => onGenerateCustomRegion(pickedCoord.lat, pickedCoord.lon)}
            >
              <Play size={14} /> Generate &amp; Play This Region
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
