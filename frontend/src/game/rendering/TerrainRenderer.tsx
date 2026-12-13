// Dynamic 2.5D topographic SVG renderer driven by GeneratedRegionMetadata.
// Renders distinct U.S. landforms (Coastal Chaparral, Alpine Conifer Basin,
// Rocky Front Range, Volcanic River Gorge, Arid Sky Islands, Appalachian Ridges).

import { memo, useMemo } from 'react'
import type { GeneratedRegionMetadata, RoadEdge, RoadNode } from '../models/types.ts'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scenarios/santaBarbaraMap.ts'

interface TerrainRendererProps {
  region: GeneratedRegionMetadata
  nodes: RoadNode[]
  edges: RoadEdge[]
  showGridTicks?: boolean
}

function buildDynamicContourRects(region: GeneratedRegionMetadata) {
  const { elevationField, landCoverField, fieldCols, fieldRows, elevationRangeM } = region
  const [minE, maxE] = elevationRangeM
  const span = Math.max(150, maxE - minE)
  const cw = WORLD_WIDTH / fieldCols
  const ch = WORLD_HEIGHT / fieldRows
  const bands: Array<{ x: number; y: number; w: number; h: number; tier: number }> = []

  for (let r = 0; r < fieldRows; r++) {
    for (let c = 0; c < fieldCols; c++) {
      const idx = r * fieldCols + c
      const cover = landCoverField[idx]
      if (cover === 'ocean' || cover === 'water_reservoir') continue
      const norm = (elevationField[idx] - minE) / span
      const tier = norm > 0.78 ? 4 : norm > 0.58 ? 3 : norm > 0.38 ? 2 : norm > 0.2 ? 1 : 0
      if (tier > 0) {
        bands.push({ x: c * cw, y: r * ch, w: cw + 1, h: ch + 1, tier })
      }
    }
  }
  return bands
}

export const TerrainRenderer = memo(function TerrainRenderer({
  region,
  nodes,
  edges,
  showGridTicks = true,
}: TerrainRendererProps) {
  const { theme } = region
  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const contourCells = useMemo(() => buildDynamicContourRects(region), [region])
  const gradId = `fw-land-${region.seed}`
  const waterGradId = `fw-water-${region.seed}`

  return (
    <g className="terrain-base-layer" aria-hidden="true">
      <defs>
        <linearGradient
          id={gradId}
          x1="0"
          y1="0"
          x2={region.landform === 'river_gorge_cascades' || region.landform === 'rocky_front_range' ? '1' : '0.18'}
          y2={region.landform === 'river_gorge_cascades' || region.landform === 'rocky_front_range' ? '0.2' : '1'}
        >
          <stop offset="0%" stopColor={theme.landTop} />
          <stop offset="50%" stopColor={theme.landMid} />
          <stop offset="100%" stopColor={theme.landLow} />
        </linearGradient>
        <linearGradient id={waterGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.waterMain} />
          <stop offset="100%" stopColor={theme.waterDeep} />
        </linearGradient>
        <pattern id="fw-topo-grid" width="41.6667" height="42.6667" patternUnits="userSpaceOnUse">
          <path d="M 41.6667 0 L 0 0 0 42.6667" fill="none" stroke="#142B2B" strokeOpacity="0.065" strokeWidth="0.7" />
        </pattern>
        <g id={`fw-pine-${region.seed}`}>
          <ellipse cx="2" cy="2" rx="6" ry="2.6" fill="#142B2B" opacity="0.18" />
          <path d="M 0 1 L 0 -5" stroke="#4F3D2F" strokeWidth="1.8" />
          <path d="M -6 -2 L 0 -17 L 6 -2 Z" fill={theme.treePrimary} />
          <path d="M 0 -17 L 6 -2 L 0 -2 Z" fill={theme.treeShadow} />
        </g>
        <g id={`fw-shrub-${region.seed}`}>
          <ellipse cx="1" cy="2" rx="6.5" ry="2.8" fill="#142B2B" opacity="0.11" />
          <circle cx="-3" cy="-1" r="4" fill={theme.shrubPrimary} />
          <circle cx="3" cy="-1.5" r="3.6" fill={theme.treePrimary} opacity="0.82" />
          <circle cx="0" cy="-3.8" r="3.4" fill={theme.shrubPrimary} />
        </g>
        <g id={`fw-peak-${region.seed}`}>
          <path d="M -38 0 L -11 -30 L 8 -46 L 42 0 Z" fill={theme.peakLight} />
          <path d="M 8 -46 L 42 0 L 11 0 L 16 -14 L 4 -24 Z" fill={theme.peakDark} />
          <path d="M -11 -30 L 8 -46 L 20 -31 L 10 -35 L 3 -29 L -4 -33 Z" fill={theme.peakSnow} opacity="0.86" />
        </g>
      </defs>

      {/* Base regional land gradient */}
      <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill={`url(#${gradId})`} />

      {/* Dynamic topographic elevation relief bands */}
      <g>
        {contourCells.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={b.tier >= 3 ? 6 : 4}
            fill={theme.contourFill}
            fillOpacity={0.07 + b.tier * 0.068}
            stroke={b.tier >= 2 ? theme.contourStroke : 'none'}
            strokeOpacity={0.14 + b.tier * 0.04}
            strokeWidth={0.75}
          />
        ))}
      </g>

      {/* Regional rivers & canyon drainages */}
      <g opacity="0.62">
        {region.riverPaths.map((d, idx) => (
          <path
            key={idx}
            d={d}
            fill="none"
            stroke={theme.waterMain}
            strokeWidth={region.landform === 'appalachian_piedmont' ? 11 : 4.2}
            strokeLinecap="round"
          />
        ))}
      </g>

      {/* Major water bodies (Pacific coast, Alpine lake, Columbia Gorge, reservoirs) */}
      {region.waterPolygons.map((d, idx) => (
        <g key={idx}>
          <path
            d={d}
            fill={`url(#${waterGradId})`}
            stroke="#F6F3EB"
            strokeOpacity="0.68"
            strokeWidth="3.2"
          />
          <path
            d={d}
            fill="none"
            stroke={theme.waterDeep}
            strokeOpacity="0.55"
            strokeWidth="1.4"
          />
        </g>
      ))}

      {/* 2.5D Mountain Peaks */}
      {region.peakMarkers.map((p, idx) => (
        <use
          key={idx}
          href={`#fw-peak-${region.seed}`}
          transform={`translate(${p.x} ${p.y}) scale(${p.scale})`}
        />
      ))}

      {/* Subtle 1.5 km grid */}
      {showGridTicks && <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#fw-topo-grid)" />}

      {/* Biome vegetation scatter */}
      <g opacity="0.86">
        {region.floraClusters.map((f, i) => (
          <use
            key={i}
            href={f.kind === 'pine' ? `#fw-pine-${region.seed}` : `#fw-shrub-${region.seed}`}
            transform={`translate(${f.x} ${f.y}) scale(${f.scale})`}
          />
        ))}
      </g>

      {/* Local neighborhood building blocks (matches restricted placement zones) */}
      {region.buildingBlocks.map((blk, bi) => (
        <g key={bi} opacity="0.74">
          {Array.from({ length: 8 }, (_, idx) => {
            const bx = blk.x1 + 3 + (idx % 4) * 13.5
            const by = blk.y1 + 3 + Math.floor(idx / 4) * 15
            return (
              <g key={idx}>
                <rect x={bx + 1.5} y={by + 2} width="10" height="9" rx="1.5" fill="#142B2B" opacity="0.18" />
                <rect x={bx} y={by} width="10" height="9" rx="1.5" fill="#D5C8B2" stroke="#8A7E6B" strokeWidth="0.9" />
              </g>
            )
          })}
        </g>
      ))}

      {/* Connected Procedural Road Network */}
      <g className="road-network">
        {edges.map((e) => {
          const a = nodesById.get(e.from)
          const b = nodesById.get(e.to)
          if (!a || !b) return null
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          const bend = e.roadClass === 'highway' ? 6 : 12
          const dx = b.x - a.x
          const dy = b.y - a.y
          const len = Math.max(1, Math.hypot(dx, dy))
          const cx = mx - (dy / len) * bend
          const cy = my + (dx / len) * bend
          const d = `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`
          const isClosedEdge = a.closed || b.closed
          const outerW = e.roadClass === 'highway' ? 8.5 : e.roadClass === 'arterial' ? 6.5 : 5
          const innerW = e.roadClass === 'highway' ? 5.2 : e.roadClass === 'arterial' ? 3.8 : 2.8

          return (
            <g key={`${e.from}-${e.to}`}>
              <path
                d={d}
                fill="none"
                stroke={isClosedEdge ? '#8C4D43' : '#7D7563'}
                strokeWidth={outerW}
                strokeLinecap="round"
                opacity={isClosedEdge ? 0.55 : 0.72}
              />
              <path
                d={d}
                fill="none"
                stroke={
                  isClosedEdge
                    ? '#E8B8AF'
                    : e.roadClass === 'highway'
                      ? '#FFF8E3'
                      : e.roadClass === 'trail_road'
                        ? '#E5D8BA'
                        : '#FAF4E4'
                }
                strokeWidth={innerW}
                strokeLinecap="round"
                strokeDasharray={e.roadClass === 'trail_road' || isClosedEdge ? '6 5' : undefined}
              />
            </g>
          )
        })}
      </g>

      {/* Regional Cartographic Labels */}
      <g
        fontFamily="Inter, system-ui, sans-serif"
        fontWeight="700"
        letterSpacing="2.8"
        fontSize="10.5"
        fill={theme.labelColor}
        opacity="0.68"
      >
        {region.regionLabels.map((lbl, idx) => (
          <text key={idx} x={lbl.x} y={lbl.y} fill={lbl.light ? '#F6F3EB' : theme.labelColor} opacity={lbl.light ? 0.92 : 0.68}>
            {lbl.text}
          </text>
        ))}
        {region.waterLabel && (
          <text
            x={region.waterLabel.x}
            y={region.waterLabel.y}
            fontSize="12"
            fill="#E6F5FC"
            opacity="0.9"
            letterSpacing="4"
          >
            {region.waterLabel.text}
          </text>
        )}
      </g>
    </g>
  )
})
