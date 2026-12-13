// Dynamic 2.5D topographic SVG renderer driven by GeneratedRegionMetadata.
// Renders smooth Marching-Squares elevation contour isolines, directional NW
// hillshade relief, index elevation callouts, road water-crossing bridges,
// and distinct U.S. landforms across all campaign and custom U.S. regions.

import { memo, useMemo } from 'react'
import type { GeneratedRegionMetadata, RoadEdge, RoadNode } from '../models/types.ts'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scenarios/santaBarbaraMap.ts'
import {
  buildHillshadePatches,
  buildTopographicContours,
  detectRoadBridges,
} from '../engine/TerrainContours.ts'

interface TerrainRendererProps {
  region: GeneratedRegionMetadata
  nodes: RoadNode[]
  edges: RoadEdge[]
  showGridTicks?: boolean
}

export const TerrainRenderer = memo(function TerrainRenderer({
  region,
  nodes,
  edges,
  showGridTicks = true,
}: TerrainRendererProps) {
  const { theme } = region
  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const contourLevels = useMemo(() => buildTopographicContours(region, 6), [region])
  const hillshadePatches = useMemo(() => buildHillshadePatches(region), [region])
  const bridges = useMemo(() => detectRoadBridges(region, nodes, edges), [region, nodes, edges])

  const gradId = `fw-land-${region.seed}`
  const waterGradId = `fw-water-${region.seed}`
  const hillBlurId = `fw-hillblur-${region.seed}`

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
        <filter id={hillBlurId} x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <pattern id="fw-topo-grid" width="41.6667" height="42.6667" patternUnits="userSpaceOnUse">
          <path d="M 41.6667 0 L 0 0 0 42.6667" fill="none" stroke="#142B2B" strokeOpacity="0.055" strokeWidth="0.65" />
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

      {/* 1. Base regional land gradient */}
      <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill={`url(#${gradId})`} />

      {/* 2. Directional NW Hillshade Relief (smooth blurred slopes — no blocky tiles) */}
      <g filter={`url(#${hillBlurId})`} opacity="0.85">
        {hillshadePatches.map((p, idx) => (
          <rect
            key={idx}
            x={p.x}
            y={p.y}
            width={p.w}
            height={p.h}
            rx="6"
            fill={p.kind === 'lit' ? '#FFFDF5' : '#142B2B'}
            fillOpacity={p.kind === 'lit' ? p.opacity * 1.15 : p.opacity}
          />
        ))}
      </g>

      {/* 3. Smooth Marching-Squares Topographic Contour Isolines + Index Elevation Labels */}
      <g className="topo-contours">
        {contourLevels.map((lv) => (
          <g key={lv.elevationM}>
            {lv.pathD && (
              <path
                d={lv.pathD}
                fill="none"
                stroke={theme.contourStroke}
                strokeWidth={lv.isIndex ? 1.45 : 0.8}
                strokeOpacity={lv.isIndex ? 0.42 : 0.24}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {lv.isIndex && lv.labelPoint && (
              <g transform={`translate(${lv.labelPoint.x} ${lv.labelPoint.y})`}>
                <rect
                  x="-17"
                  y="-6"
                  width="34"
                  height="11.5"
                  rx="3"
                  fill={theme.landMid}
                  fillOpacity="0.86"
                />
                <text
                  y="2.6"
                  textAnchor="middle"
                  fill={theme.contourStroke}
                  fontSize="7.5"
                  fontWeight="750"
                  fontFamily="ui-monospace, monospace"
                  opacity="0.85"
                >
                  {lv.elevationM}m
                </text>
              </g>
            )}
          </g>
        ))}
      </g>

      {/* 4. Regional rivers & canyon drainages */}
      <g opacity="0.68">
        {region.riverPaths.map((d, idx) => (
          <g key={idx}>
            <path
              d={d}
              fill="none"
              stroke={theme.waterDeep}
              strokeWidth={region.landform === 'appalachian_piedmont' ? 13 : 5.6}
              strokeOpacity="0.28"
              strokeLinecap="round"
            />
            <path
              d={d}
              fill="none"
              stroke={theme.waterMain}
              strokeWidth={region.landform === 'appalachian_piedmont' ? 10 : 3.8}
              strokeLinecap="round"
            />
          </g>
        ))}
      </g>

      {/* 5. Major water bodies with shoreline bathymetry rim */}
      {region.waterPolygons.map((d, idx) => (
        <g key={idx}>
          <path
            d={d}
            fill={`url(#${waterGradId})`}
            stroke="#F6F3EB"
            strokeOpacity="0.72"
            strokeWidth="3.4"
          />
          <path
            d={d}
            fill="none"
            stroke={theme.waterDeep}
            strokeOpacity="0.52"
            strokeWidth="1.4"
          />
          <path
            d={d}
            fill="none"
            stroke="#E6F5FC"
            strokeOpacity="0.28"
            strokeWidth="7"
            strokeDasharray="12 10"
          />
        </g>
      ))}

      {/* 6. 2.5D Mountain Peaks with summit elevation tags */}
      {region.peakMarkers.map((p, idx) => (
        <g key={idx} transform={`translate(${p.x} ${p.y})`}>
          <use href={`#fw-peak-${region.seed}`} transform={`scale(${p.scale})`} />
          {idx < 3 && (
            <text
              y="10"
              textAnchor="middle"
              fill={theme.labelColor}
              fontSize="7.5"
              fontWeight="750"
              fontFamily="ui-monospace, monospace"
              opacity="0.72"
            >
              ▲ {p.elevationM}m
            </text>
          )}
        </g>
      ))}

      {/* 7. Subtle 1.5 km grid */}
      {showGridTicks && <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#fw-topo-grid)" />}

      {/* 8. Biome vegetation scatter */}
      <g opacity="0.86">
        {region.floraClusters.map((f, i) => (
          <use
            key={i}
            href={f.kind === 'pine' ? `#fw-pine-${region.seed}` : `#fw-shrub-${region.seed}`}
            transform={`translate(${f.x} ${f.y}) scale(${f.scale})`}
          />
        ))}
      </g>

      {/* 9. Local neighborhood building blocks (matches restricted placement zones) */}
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

      {/* 10. Connected Procedural Road Network */}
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

        {/* Bridge abutment markings where roads cross water bodies */}
        {bridges.map((br) => (
          <g key={br.id} transform={`translate(${br.x} ${br.y}) rotate(${br.angleDeg})`}>
            <rect x="-10" y="-6.5" width="20" height="13" rx="2" fill="none" stroke="#475569" strokeWidth="1.6" />
            <line x1="-10" y1="-6.5" x2="10" y2="-6.5" stroke="#1E293B" strokeWidth="2.2" />
            <line x1="-10" y1="6.5" x2="10" y2="6.5" stroke="#1E293B" strokeWidth="2.2" />
          </g>
        ))}
      </g>

      {/* 11. Regional Cartographic Labels */}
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
