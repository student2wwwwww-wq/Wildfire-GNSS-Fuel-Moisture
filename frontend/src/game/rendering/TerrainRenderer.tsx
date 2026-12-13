// Original 2.5D topographic SVG renderer inspired by Santa Barbara County chaparral.
// Pure vector artwork: mountain ridges, elevation contours, coastline, reservoir,
// vegetation clusters, neighborhoods, roads, and landmarks.

import { memo, useMemo } from 'react'
import type { RoadEdge, RoadNode } from '../models/types.ts'
import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  coastlineY,
  elevationAt,
  landCoverAt,
} from '../scenarios/santaBarbaraMap.ts'

interface TerrainRendererProps {
  nodes: RoadNode[]
  edges: RoadEdge[]
  showGridTicks?: boolean
}

function buildCoastPath(): string {
  const pts: string[] = [`M 0 ${WORLD_HEIGHT + 20}`]
  for (let x = 0; x <= WORLD_WIDTH; x += 16) {
    pts.push(`L ${x} ${coastlineY(x).toFixed(1)}`)
  }
  pts.push(`L ${WORLD_WIDTH} ${WORLD_HEIGHT + 20} Z`)
  return pts.join(' ')
}

function buildShoreWavePath(offsetY: number): string {
  const pts: string[] = []
  for (let x = 0; x <= WORLD_WIDTH; x += 24) {
    const y = coastlineY(x) + offsetY + Math.sin(x * 0.045 + offsetY) * 2.5
    pts.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(1)}`)
  }
  return pts.join(' ')
}

function buildRidgeContourPaths(): Array<{ d: string; elev: number }> {
  const contours: Array<{ d: string; elev: number }> = []
  const levels = [260, 420, 580, 740, 900]
  for (const level of levels) {
    const topPts: string[] = []
    const botPts: string[] = []
    for (let x = 20; x <= WORLD_WIDTH - 20; x += 22) {
      let minY = -1
      let maxY = -1
      for (let y = 18; y < coastlineY(x) - 18; y += 10) {
        if (elevationAt(x, y) >= level) {
          if (minY === -1) minY = y
          maxY = y
        }
      }
      if (minY !== -1 && maxY > minY + 12) {
        topPts.push(`${x},${minY}`)
        botPts.unshift(`${x},${maxY}`)
      }
    }
    if (topPts.length > 4) {
      contours.push({
        elev: level,
        d: `M ${topPts[0]} L ${topPts.slice(1).join(' L ')} L ${botPts.join(' L ')} Z`,
      })
    }
  }
  return contours
}

function buildVegetationClusters(): Array<{ x: number; y: number; kind: 'pine' | 'chaparral'; scale: number }> {
  const items: Array<{ x: number; y: number; kind: 'pine' | 'chaparral'; scale: number }> = []
  // Deterministic low-discrepancy scatter
  for (let i = 0; i < 165; i++) {
    const x = ((i * 197 + 43) % (WORLD_WIDTH - 40)) + 20
    const y = ((i * 131 + 29) % 455) + 22
    const cover = landCoverAt(x, y)
    if (cover === 'dense_forest') {
      items.push({ x, y, kind: 'pine', scale: 0.75 + (i % 4) * 0.14 })
    } else if (cover === 'chaparral' && i % 2 === 0) {
      items.push({ x, y, kind: 'chaparral', scale: 0.72 + (i % 3) * 0.15 })
    }
  }
  return items
}

export const TerrainRenderer = memo(function TerrainRenderer({
  nodes,
  edges,
  showGridTicks = true,
}: TerrainRendererProps) {
  const coastPath = useMemo(() => buildCoastPath(), [])
  const wave1 = useMemo(() => buildShoreWavePath(18), [])
  const wave2 = useMemo(() => buildShoreWavePath(40), [])
  const wave3 = useMemo(() => buildShoreWavePath(66), [])
  const contours = useMemo(() => buildRidgeContourPaths(), [])
  const flora = useMemo(() => buildVegetationClusters(), [])
  const nodesById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])

  return (
    <g className="terrain-base-layer" aria-hidden="true">
      <defs>
        <linearGradient id="fw-land-grad" x1="0" y1="0" x2="0.15" y2="1">
          <stop offset="0%" stopColor="#D7E0C4" />
          <stop offset="48%" stopColor="#E4E1C6" />
          <stop offset="100%" stopColor="#EFE9D5" />
        </linearGradient>
        <linearGradient id="fw-ocean-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5AA9D4" />
          <stop offset="45%" stopColor="#479DCC" />
          <stop offset="100%" stopColor="#2C739E" />
        </linearGradient>
        <linearGradient id="fw-ridge-sun" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8AA98A" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#4D7862" stopOpacity="0.28" />
        </linearGradient>
        <pattern id="fw-topo-grid" width="41.6667" height="42.6667" patternUnits="userSpaceOnUse">
          <path d="M 41.6667 0 L 0 0 0 42.6667" fill="none" stroke="#142B2B" strokeOpacity="0.065" strokeWidth="0.7" />
        </pattern>
        <g id="fw-pine-tree">
          <ellipse cx="2" cy="2" rx="6" ry="2.6" fill="#142B2B" opacity="0.18" />
          <path d="M 0 1 L 0 -5" stroke="#4F3D2F" strokeWidth="1.8" />
          <path d="M -6 -2 L 0 -17 L 6 -2 Z" fill="#2A6551" />
          <path d="M 0 -17 L 6 -2 L 0 -2 Z" fill="#194B3C" />
        </g>
        <g id="fw-chaparral-shrub">
          <ellipse cx="1" cy="2" rx="7" ry="3" fill="#142B2B" opacity="0.12" />
          <circle cx="-3" cy="-1" r="4.2" fill="#6F9465" />
          <circle cx="3" cy="-1.5" r="3.8" fill="#5A8357" />
          <circle cx="0" cy="-4" r="3.6" fill="#82A773" />
        </g>
        <g id="fw-peak-25d">
          <path d="M -38 0 L -11 -30 L 8 -46 L 42 0 Z" fill="#829B89" />
          <path d="M 8 -46 L 42 0 L 11 0 L 16 -14 L 4 -24 Z" fill="#476657" />
          <path d="M -11 -30 L 8 -46 L 20 -31 L 10 -35 L 3 -29 L -4 -33 Z" fill="#F6F3EB" opacity="0.82" />
        </g>
      </defs>

      {/* Base land parchment */}
      <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#fw-land-grad)" />

      {/* Coastal urban valley tint */}
      <path
        d="M 190 485 Q 350 400 540 420 T 870 435 L 910 520 L 180 515 Z"
        fill="#ECE6D4"
        opacity="0.75"
      />

      {/* Elevation contour bands (2.5D relief shading) */}
      {contours.map((c, idx) => (
        <path
          key={c.elev}
          d={c.d}
          fill={idx >= 3 ? '#6F8E7B' : '#96B38B'}
          fillOpacity={0.14 + idx * 0.055}
          stroke="#466B58"
          strokeOpacity={0.34 + idx * 0.06}
          strokeWidth={idx >= 3 ? 1.25 : 0.85}
        />
      ))}

      {/* Lake Cachuma-inspired inland reservoir */}
      <g transform="translate(245 108) rotate(-14)">
        <ellipse cx="0" cy="0" rx="70" ry="27" fill="#479DCC" stroke="#2D759B" strokeWidth="2.5" />
        <ellipse cx="-12" cy="-5" rx="44" ry="12" fill="#7AC0E3" opacity="0.45" />
      </g>

      {/* Creek drainages from ridge to valley/ocean */}
      <path
        d="M 480 218 Q 496 290 525 360 T 518 485 M 640 165 Q 675 240 715 340 T 728 505 M 215 245 Q 202 330 212 455"
        fill="none"
        stroke="#62AAC7"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.58"
      />

      {/* 2.5D Santa Ynez ridge peaks */}
      {[
        [128, 250, 0.85],
        [248, 224, 0.78],
        [452, 206, 0.92],
        [636, 212, 1.05],
        [784, 152, 0.95],
        [878, 204, 0.8],
      ].map(([x, y, s]) => (
        <use key={`${x}-${y}`} href="#fw-peak-25d" transform={`translate(${x} ${y}) scale(${s})`} />
      ))}

      {/* Pacific Ocean coastline */}
      <path d={coastPath} fill="url(#fw-ocean-grad)" />
      <path d={buildShoreWavePath(0)} fill="none" stroke="#F6F3EB" strokeWidth="4" opacity="0.85" />
      <path d={wave1} fill="none" stroke="#B6E1F4" strokeWidth="1.7" opacity="0.55" />
      <path d={wave2} fill="none" stroke="#9BD3EE" strokeWidth="1.3" opacity="0.4" />
      <path d={wave3} fill="none" stroke="#85C6E8" strokeWidth="1.1" opacity="0.3" />

      {/* Subtle 1.5 km tactical grid overlay */}
      {showGridTicks && <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="url(#fw-topo-grid)" />}

      {/* Vegetation scatter (chaparral & upland forest) */}
      <g opacity="0.86">
        {flora.map((f, i) => (
          <use
            key={i}
            href={f.kind === 'pine' ? '#fw-pine-tree' : '#fw-chaparral-shrub'}
            transform={`translate(${f.x} ${f.y}) scale(${f.scale})`}
          />
        ))}
      </g>

      {/* Residential neighborhood building blocks (matches restricted drop zones) */}
      {[
        { x: 355, y: 430, cols: 4, rows: 2 },
        { x: 565, y: 452, cols: 4, rows: 2 },
        { x: 725, y: 466, cols: 4, rows: 2 },
      ].map((blk, bi) => (
        <g key={bi} opacity="0.72">
          {Array.from({ length: blk.cols * blk.rows }, (_, idx) => {
            const bx = blk.x + (idx % blk.cols) * 14
            const by = blk.y + Math.floor(idx / blk.cols) * 15
            return (
              <g key={idx}>
                <rect x={bx + 1.5} y={by + 2} width="10" height="9" rx="1.5" fill="#142B2B" opacity="0.18" />
                <rect x={bx} y={by} width="10" height="9" rx="1.5" fill="#D5C8B2" stroke="#8A7E6B" strokeWidth="0.9" />
              </g>
            )
          })}
        </g>
      ))}

      {/* Connected Santa Barbara Road Network */}
      <g className="road-network">
        {edges.map((e) => {
          const a = nodesById.get(e.from)
          const b = nodesById.get(e.to)
          if (!a || !b) return null
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          // Gentle natural curve along foothills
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
        letterSpacing="3.2"
        fontSize="11"
        fill="#1F423B"
        opacity="0.62"
      >
        <text x="345" y="176">SANTA YNEZ MOUNTAINS</text>
        <text x="200" y="112" fontSize="9.5" fill="#F6F3EB" opacity="0.92" letterSpacing="2">
          CACHUMA
        </text>
        <text x="695" y="92" fontSize="10">LOS PADRES BACKCOUNTRY</text>
        <text x="345" y="405" fontSize="10">SANTA BARBARA FOOTHILLS</text>
        <text x="88" y="575" fontSize="13" fill="#E6F5FC" opacity="0.88" letterSpacing="5">
          PACIFIC OCEAN
        </text>
      </g>
    </g>
  )
})
