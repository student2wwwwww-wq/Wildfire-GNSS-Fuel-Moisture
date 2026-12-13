// Renders all 10 environmental data layers over the 24x15 spatial grid with
// colorblind-accessible palettes and strict visual distinction for Unknown/Unobserved cells.

import { memo } from 'react'
import type {
  EnvironmentCell,
  FieldInspectionRecord,
  FixedStation,
  LiveHotspotProjection,
  MapLayerId,
  WildfireContextZone,
} from '../models/types.ts'
import { CELL_HEIGHT, CELL_WIDTH } from '../scenarios/santaBarbaraMap.ts'

function moistureColor(val: number): string {
  // Colorblind-safe amber -> gold -> sage -> deep teal
  if (val <= 66) return '#D97706'
  if (val <= 75) return '#EAB308'
  if (val <= 86) return '#A3B85B'
  if (val <= 98) return '#4CAF78'
  return '#1D7484'
}

function uncertaintyColor(u: number): string {
  if (u <= 0.28) return '#15803D'
  if (u <= 0.5) return '#2E93B8'
  if (u <= 0.72) return '#6D68A8'
  return '#475569'
}

interface CoverageRendererProps {
  cells: EnvironmentCell[]
  stations: FixedStation[]
  fireZones: WildfireContextZone[]
  inspections: FieldInspectionRecord[]
  liveHotspots?: LiveHotspotProjection[]
  showLiveFirmsOverlay?: boolean
  selectedHotspotId?: string | null
  onSelectHotspot?: (hotspot: LiveHotspotProjection) => void
  activeLayer: MapLayerId
  selectedCellIndex: number | null
  fieldDispatchMode: boolean
  onSelectCell: (cellIndex: number) => void
}

export const CoverageRenderer = memo(function CoverageRenderer({
  cells,
  stations,
  fireZones,
  inspections,
  liveHotspots = [],
  showLiveFirmsOverlay = false,
  selectedHotspotId = null,
  onSelectHotspot,
  activeLayer,
  selectedCellIndex,
  fieldDispatchMode,
  onSelectCell,
}: CoverageRendererProps) {
  return (
    <g className="environmental-data-layer">
      <defs>
        <pattern
          id="fw-unknown-hatch"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="8" height="8" fill="#142B2B" fillOpacity="0.16" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="#F6F3EB" strokeOpacity="0.28" strokeWidth="1.8" />
        </pattern>
        <pattern
          id="fw-fire-hatch"
          width="9"
          height="9"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-35)"
        >
          <line x1="0" y1="0" x2="0" y2="9" stroke="#C2410C" strokeOpacity="0.55" strokeWidth="2.4" />
        </pattern>
      </defs>

      {/* Grid cell data visualization */}
      {activeLayer !== 'terrain' &&
        cells.map((cell) => {
          if (!cell.monitorable) return null
          const x = cell.col * CELL_WIDTH
          const y = cell.row * CELL_HEIGHT
          let fill: string | null = null
          let opacity = 0.52

          switch (activeLayer) {
            case 'coverage':
              if (!cell.observed) {
                fill = 'url(#fw-unknown-hatch)'
                opacity = 0.85
              } else {
                fill = cell.uncertainty < 0.42 ? '#1F7A63' : '#5BB98C'
                opacity = cell.uncertainty < 0.42 ? 0.36 : 0.28
              }
              break

            case 'moisture':
              if (cell.estimatedMoisturePct === null) {
                fill = 'url(#fw-unknown-hatch)'
                opacity = 0.88
              } else {
                fill = moistureColor(cell.estimatedMoisturePct)
                opacity = 0.52
              }
              break

            case 'uncertainty':
              fill = cell.observed ? uncertaintyColor(cell.uncertainty) : 'url(#fw-unknown-hatch)'
              opacity = cell.observed ? 0.46 : 0.9
              break

            case 'freshness':
              if (!cell.observed) {
                fill = 'url(#fw-unknown-hatch)'
                opacity = 0.78
              } else if (cell.freshness >= 0.72) {
                fill = '#0EA5E9'
                opacity = 0.42
              } else if (cell.freshness >= 0.4) {
                fill = '#5FAEA1'
                opacity = 0.38
              } else {
                fill = '#A3A380'
                opacity = 0.45
              }
              break

            case 'satellites':
              fill =
                cell.satelliteVisibility >= 0.8
                  ? '#0284C7'
                  : cell.satelliteVisibility >= 0.62
                    ? '#60A5FA'
                    : '#334155'
              opacity = 0.38
              break

            case 'stations':
              if (cell.observedByStation) {
                fill = '#2563EB'
                opacity = 0.28
              } else {
                fill = 'url(#fw-unknown-hatch)'
                opacity = 0.55
              }
              break

            case 'vehicle_contribution':
              if (cell.vehicleContribution >= 0.65) {
                fill = '#FF703D'
                opacity = 0.48
              } else if (cell.vehicleContribution >= 0.2) {
                fill = '#F59E0B'
                opacity = 0.36
              } else if (cell.observedByStation) {
                fill = '#3B82F6'
                opacity = 0.22
              } else {
                fill = 'url(#fw-unknown-hatch)'
                opacity = 0.5
              }
              break

            case 'field_priority':
              if (cell.inspected) {
                fill = cell.inspectionConfirmedAnomaly ? '#FF703D' : '#4CAF78'
                opacity = 0.42
              } else if (cell.priorityScore >= 0.46) {
                fill = '#FF703D'
                opacity = 0.52
              } else if (cell.priorityScore >= 0.25) {
                fill = '#F5B041'
                opacity = 0.32
              } else if (!cell.observed) {
                fill = 'url(#fw-unknown-hatch)'
                opacity = 0.65
              }
              break

            case 'fire_context':
              fill = null
              break
          }

          const isSelected = selectedCellIndex === cell.index
          const clickable = true

          return (
            <g key={cell.index}>
              {fill && (
                <rect
                  x={x + 0.5}
                  y={y + 0.5}
                  width={CELL_WIDTH - 1}
                  height={CELL_HEIGHT - 1}
                  rx="2.5"
                  fill={fill}
                  fillOpacity={opacity}
                  stroke={isSelected ? '#FF703D' : fieldDispatchMode && cell.priorityScore >= 0.46 ? '#FF703D' : 'none'}
                  strokeWidth={isSelected ? 2.4 : 1.5}
                  style={{ cursor: clickable ? 'pointer' : 'default' }}
                  onClick={() => onSelectCell(cell.index)}
                />
              )}
              {!fill && (isSelected || fieldDispatchMode) && (
                <rect
                  x={x + 0.5}
                  y={y + 0.5}
                  width={CELL_WIDTH - 1}
                  height={CELL_HEIGHT - 1}
                  fill="transparent"
                  stroke={isSelected ? '#FF703D' : 'rgba(20,43,43,0.12)'}
                  strokeWidth={isSelected ? 2.2 : 0.6}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectCell(cell.index)}
                />
              )}
              {/* High-priority field inspection diamond marker */}
              {!cell.inspected && cell.priorityScore >= 0.46 && (activeLayer === 'field_priority' || activeLayer === 'coverage' || activeLayer === 'moisture' || fieldDispatchMode) && (
                <g
                  transform={`translate(${cell.x} ${cell.y})`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectCell(cell.index)}
                >
                  <polygon
                    points="0,-8 8,0 0,8 -8,0"
                    fill="#FF703D"
                    stroke="#F6F3EB"
                    strokeWidth="1.6"
                    className="fw-priority-beacon"
                  />
                </g>
              )}
            </g>
          )
        })}

      {/* Historical Wildfire Context Polygons (visible in fire_context layer) */}
      {activeLayer === 'fire_context' &&
        fireZones.map((zone) => (
          <g key={zone.id} pointerEvents="none">
            <polygon
              points={zone.points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="url(#fw-fire-hatch)"
              stroke="#C2410C"
              strokeWidth="2.2"
              strokeDasharray="6 4"
            />
            <text
              x={zone.points[0].x + 28}
              y={zone.points[0].y + 18}
              fontSize="9.5"
              fontWeight="700"
              fill="#7C2D12"
            >
              {zone.year} Sim. Context ({zone.acres.toLocaleString()} ac)
            </text>
          </g>
        ))}

      {/* Real Live NASA FIRMS VIIRS 24h & CAL FIRE Context Markers (strictly contextual) */}
      {(activeLayer === 'fire_context' || showLiveFirmsOverlay) &&
        liveHotspots.length > 0 && (
          <g
            className="live-firms-context-layer"
            data-interactive="true"
            pointerEvents={fieldDispatchMode ? 'none' : undefined}
          >
            {liveHotspots.map((h) => {
              const isSelected = selectedHotspotId === h.id
              const frpRadius =
                h.source === 'calfire'
                  ? 10
                  : Math.max(5.5, Math.min(12, 5.5 + Math.sqrt(Math.max(0, h.frp ?? 5)) * 0.7))
              return (
                <g
                  key={h.id}
                  transform={`translate(${h.x} ${h.y})`}
                  style={{ cursor: onSelectHotspot ? 'pointer' : 'default' }}
                  role={onSelectHotspot ? 'button' : undefined}
                  tabIndex={onSelectHotspot ? 0 : undefined}
                  aria-label={`Live ${h.source === 'firms' ? 'NASA FIRMS VIIRS' : 'CAL FIRE'} context marker`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectHotspot?.(h)
                  }}
                  onKeyDown={(e) => {
                    if (onSelectHotspot && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      onSelectHotspot(h)
                    }
                  }}
                >
                  <circle
                    r={frpRadius + 5}
                    fill={h.source === 'calfire' ? '#D97706' : '#EF4444'}
                    fillOpacity="0.2"
                    stroke={h.source === 'calfire' ? '#B45309' : '#DC2626'}
                    strokeWidth={isSelected ? '2.2' : '1.2'}
                    className="fw-pulse-ring-slow"
                  />
                  <circle
                    r={frpRadius}
                    fill={h.source === 'calfire' ? '#F59E0B' : '#DC2626'}
                    fillOpacity="0.88"
                    stroke="#FFF7ED"
                    strokeWidth={isSelected ? '2.4' : '1.5'}
                  />
                  <circle r="2.2" fill="#FEF08A" />
                </g>
              )
            })}
          </g>
        )}

      {/* Fixed Monitoring Stations */}
      {stations.map((st) => (
        <g key={st.id} transform={`translate(${st.x} ${st.y})`} pointerEvents="none">
          <circle
            r={st.online ? 68 : 42}
            fill={st.online ? '#479DCC' : '#DC2626'}
            fillOpacity={activeLayer === 'stations' ? 0.14 : 0.06}
            stroke={st.online ? '#2563EB' : '#DC2626'}
            strokeWidth={activeLayer === 'stations' ? 2 : 1.2}
            strokeDasharray={st.online ? '5 4' : '3 3'}
          />
          {/* Station tower icon */}
          <polygon
            points="0,-13 10,8 -10,8"
            fill={st.online ? '#123B32' : '#991B1B'}
            stroke="#F6F3EB"
            strokeWidth="1.8"
          />
          <circle cy="-3" r="3" fill={st.online ? '#4CAF78' : '#FCA5A5'} />
          <g transform="translate(0 19)">
            <rect x="-24" y="-8" width="48" height="14" rx="4" fill="#142B2B" fillOpacity="0.86" />
            <text
              y="2"
              textAnchor="middle"
              fill={st.online ? '#A7F3D0' : '#FCA5A5'}
              fontSize="8.5"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {st.code}{st.online ? '' : '!'}
            </text>
          </g>
        </g>
      ))}

      {/* Completed Field Team Inspections */}
      {inspections.map((insp) => (
        <g key={insp.id} transform={`translate(${insp.x} ${insp.y})`} pointerEvents="none">
          <circle
            r="13"
            fill={insp.confirmedDryAnomaly ? '#FF703D' : '#4CAF78'}
            fillOpacity="0.25"
            stroke={insp.confirmedDryAnomaly ? '#FF703D' : '#123B32'}
            strokeWidth="2"
          />
          <path
            d="M 0 -10 L 0 8 M 0 -10 L 11 -5.5 L 0 -1"
            fill={insp.confirmedDryAnomaly ? '#FF703D' : '#4CAF78'}
            stroke="#F6F3EB"
            strokeWidth="1.6"
          />
        </g>
      ))}
    </g>
  )
})
