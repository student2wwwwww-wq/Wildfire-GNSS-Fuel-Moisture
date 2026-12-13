// Pure topographic cartography engine:
// Computes smooth Marching-Squares elevation contour isolines, directional NW
// hillshade relief, road water-crossing bridges, and geographic projections
// from GeneratedRegionMetadata. Zero DOM dependencies (unit-testable).

import type { GeneratedRegionMetadata, RoadEdge, RoadNode, Vec2 } from '../models/types.ts'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scenarios/santaBarbaraMap.ts'

export interface ContourLevelPaths {
  elevationM: number
  isIndex: boolean
  pathD: string
  segmentCount: number
  labelPoint: { x: number; y: number } | null
}

export interface HillshadePatch {
  x: number
  y: number
  w: number
  h: number
  kind: 'lit' | 'shade'
  opacity: number
}

export interface BridgeMarker {
  id: string
  x: number
  y: number
  angleDeg: number
}

export interface ScaleBarSpec {
  regionWidthKm: number
  barKm: number
  barWorldUnits: number
}

/** Computes exact latitude-aware cartographic scale bar dimensions for a region & zoom level. */
export function computeRegionScaleBar(
  region: Pick<GeneratedRegionMetadata, 'centerLat' | 'minLon' | 'maxLon'>,
  zoom = 1,
): ScaleBarSpec {
  const regionWidthKm = Math.max(
    5,
    haversineKm(region.centerLat, region.minLon, region.centerLat, region.maxLon),
  )
  const kmPerWorldUnit = regionWidthKm / WORLD_WIDTH
  // Aim for a clean cartographic bar spanning ~90-140 SVG units at current zoom
  const targetKm = (115 / Math.max(0.5, zoom)) * kmPerWorldUnit
  const niceSteps = [0.5, 1, 2, 3, 4, 5, 8, 10, 15, 20]
  let barKm = niceSteps[0]
  for (const cand of niceSteps) {
    if (cand <= targetKm * 1.25) barKm = cand
  }
  const barWorldUnits = barKm / kmPerWorldUnit
  return {
    regionWidthKm: Number(regionWidthKm.toFixed(1)),
    barKm,
    barWorldUnits: Number(barWorldUnits.toFixed(1)),
  }
}

/** Inverse of regionWorldToGeo: maps geographic (lat, lon) to SVG world (x, y). */
export function geoToRegionWorld(
  region: Pick<GeneratedRegionMetadata, 'minLat' | 'maxLat' | 'minLon' | 'maxLon'>,
  lat: number,
  lon: number,
): Vec2 {
  const lonSpan = Math.max(1e-6, region.maxLon - region.minLon)
  const latSpan = Math.max(1e-6, region.maxLat - region.minLat)
  const x = ((lon - region.minLon) / lonSpan) * WORLD_WIDTH
  const y = ((region.maxLat - lat) / latSpan) * WORLD_HEIGHT
  return {
    x: Number(x.toFixed(1)),
    y: Number(y.toFixed(1)),
  }
}

/** Great-circle Haversine distance in kilometers between two geographic coordinates. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const rKm = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return rKm * c
}

/** Compass cardinal bearing string (N, NE, E, SE, S, SW, W, NW) from point 1 to point 2. */
export function compassBearing(lat1: number, lon1: number, lat2: number, lon2: number): string {
  const dLon = (lon2 - lon1) * Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180)
  const dLat = lat2 - lat1
  const deg = ((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return dirs[Math.round(deg / 45) % 8]
}

function interpEdge(v1: number, v2: number, level: number): number {
  const denom = v2 - v1
  if (Math.abs(denom) < 1e-6) return 0.5
  return Math.max(0.02, Math.min(0.98, (level - v1) / denom))
}

/**
 * Generates smooth Marching-Squares topographic contour isolines across the
 * region's heightfield. Returns one compound SVG path per elevation tier so
 * rendering remains ultra-fast (6 SVG path nodes total).
 */
export function buildTopographicContours(
  region: GeneratedRegionMetadata,
  levelCount = 6,
): ContourLevelPaths[] {
  const { elevationField, landCoverField, fieldCols, fieldRows, elevationRangeM } = region
  const [minE, maxE] = elevationRangeM
  const span = Math.max(120, maxE - minE)
  const cw = WORLD_WIDTH / fieldCols
  const ch = WORLD_HEIGHT / fieldRows

  // Choose clean rounded elevation intervals (nearest 25m or 50m)
  const rawStep = span / (levelCount + 1)
  const step = rawStep >= 150 ? Math.round(rawStep / 50) * 50 : Math.max(25, Math.round(rawStep / 25) * 25)
  const firstLevel = Math.ceil((minE + step * 0.65) / step) * step
  const levels: number[] = []
  for (let i = 0; i < levelCount; i++) {
    const lv = firstLevel + i * step
    if (lv < maxE - step * 0.25) levels.push(lv)
  }

  const isWater = (r: number, c: number) => {
    const cov = landCoverField[r * fieldCols + c]
    return cov === 'ocean' || cov === 'water_reservoir'
  }

  const elevAt = (r: number, c: number) => elevationField[r * fieldCols + c] ?? minE
  const placedLabels: Array<{ x: number; y: number }> = []

  return levels.map((level, idx) => {
    const isIndex = idx % 2 === 1
    const parts: string[] = []
    let segmentCount = 0
    let labelPoint: { x: number; y: number } | null = null
    // Target label x-position staggered across map width so index labels don't stack vertically
    const preferredLabelX = 160 + ((idx * 190) % 680)
    let bestLabelScore = Infinity

    for (let r = 0; r < fieldRows - 1; r++) {
      for (let c = 0; c < fieldCols - 1; c++) {
        // Skip cells touching water bodies so contours terminate cleanly at shorelines
        if (isWater(r, c) || isWater(r, c + 1) || isWater(r + 1, c + 1) || isWater(r + 1, c)) {
          continue
        }

        const vTL = elevAt(r, c)
        const vTR = elevAt(r, c + 1)
        const vBR = elevAt(r + 1, c + 1)
        const vBL = elevAt(r + 1, c)

        const mask =
          (vTL >= level ? 8 : 0) |
          (vTR >= level ? 4 : 0) |
          (vBR >= level ? 2 : 0) |
          (vBL >= level ? 1 : 0)

        if (mask === 0 || mask === 15) continue

        const x0 = (c + 0.5) * cw
        const y0 = (r + 0.5) * ch

        // Edge midpoints interpolated along cell perimeter:
        // top (0): TL->TR, right (1): TR->BR, bottom (2): BL->BR, left (3): TL->BL
        const pTop: Vec2 = { x: x0 + interpEdge(vTL, vTR, level) * cw, y: y0 }
        const pRight: Vec2 = { x: x0 + cw, y: y0 + interpEdge(vTR, vBR, level) * ch }
        const pBottom: Vec2 = { x: x0 + interpEdge(vBL, vBR, level) * cw, y: y0 + ch }
        const pLeft: Vec2 = { x: x0, y: y0 + interpEdge(vTL, vBL, level) * ch }

        const pairs: Array<[Vec2, Vec2]> = []
        switch (mask) {
          case 1:
          case 14:
            pairs.push([pLeft, pBottom])
            break
          case 2:
          case 13:
            pairs.push([pBottom, pRight])
            break
          case 3:
          case 12:
            pairs.push([pLeft, pRight])
            break
          case 4:
          case 11:
            pairs.push([pTop, pRight])
            break
          case 5: {
            const center = (vTL + vTR + vBR + vBL) * 0.25
            if (center >= level) {
              pairs.push([pLeft, pTop], [pBottom, pRight])
            } else {
              pairs.push([pLeft, pBottom], [pTop, pRight])
            }
            break
          }
          case 6:
          case 9:
            pairs.push([pTop, pBottom])
            break
          case 7:
          case 8:
            pairs.push([pLeft, pTop])
            break
          case 10: {
            const center = (vTL + vTR + vBR + vBL) * 0.25
            if (center >= level) {
              pairs.push([pLeft, pBottom], [pTop, pRight])
            } else {
              pairs.push([pLeft, pTop], [pBottom, pRight])
            }
            break
          }
        }

        for (const [a, b] of pairs) {
          parts.push(`M${a.x.toFixed(1)},${a.y.toFixed(1)}L${b.x.toFixed(1)},${b.y.toFixed(1)}`)
          segmentCount += 1

          if (isIndex) {
            const mx = (a.x + b.x) * 0.5
            const my = (a.y + b.y) * 0.5
            if (mx > 95 && mx < WORLD_WIDTH - 95 && my > 65 && my < WORLD_HEIGHT - 95) {
              const tooClose = placedLabels.some((p) => Math.hypot(p.x - mx, p.y - my) < 58)
              if (!tooClose) {
                const score = Math.abs(mx - preferredLabelX) + Math.abs(my - 280) * 0.45
                if (score < bestLabelScore) {
                  bestLabelScore = score
                  labelPoint = { x: Number(mx.toFixed(1)), y: Number(my.toFixed(1)) }
                }
              }
            }
          }
        }
      }
    }

    if (labelPoint) {
      placedLabels.push(labelPoint)
    }

    return {
      elevationM: Math.round(level),
      isIndex,
      pathD: parts.join(' '),
      segmentCount,
      labelPoint,
    }
  })
}

/**
 * Computes subtle NW directional hillshade relief patches from heightfield slopes.
 * Only emits patches with non-trivial gradient so SVG rendering stays fast.
 */
export function buildHillshadePatches(region: GeneratedRegionMetadata): HillshadePatch[] {
  const { elevationField, landCoverField, fieldCols, fieldRows, elevationRangeM } = region
  const [minE, maxE] = elevationRangeM
  const elevScale = Math.max(180, (maxE - minE) * 0.35)
  const cw = WORLD_WIDTH / fieldCols
  const ch = WORLD_HEIGHT / fieldRows
  const patches: HillshadePatch[] = []

  // Sun coming from NW (-0.68, -0.68)
  const lightX = -0.68
  const lightY = -0.68

  for (let r = 1; r < fieldRows - 1; r++) {
    for (let c = 1; c < fieldCols - 1; c++) {
      const idx = r * fieldCols + c
      const cov = landCoverField[idx]
      if (cov === 'ocean' || cov === 'water_reservoir') continue

      const dzdx = (elevationField[r * fieldCols + (c + 1)] - elevationField[r * fieldCols + (c - 1)]) / elevScale
      const dzdy = (elevationField[(r + 1) * fieldCols + c] - elevationField[(r - 1) * fieldCols + c]) / elevScale

      // Surface normal projection onto NW sun direction (positive = sunlit NW slope, negative = shaded SE slope)
      const dot = -(dzdx * lightX + dzdy * lightY)
      if (Math.abs(dot) < 0.08) continue

      const strength = Math.min(0.24, Math.abs(dot) * 0.22)
      patches.push({
        x: Number((c * cw).toFixed(1)),
        y: Number((r * ch).toFixed(1)),
        w: Number((cw + 1.5).toFixed(1)),
        h: Number((ch + 1.5).toFixed(1)),
        kind: dot > 0 ? 'lit' : 'shade',
        opacity: Number(strength.toFixed(3)),
      })
    }
  }

  return patches
}

/** Detects road edges that cross water bodies so cartographic bridge markers can be drawn. */
export function detectRoadBridges(
  region: GeneratedRegionMetadata,
  nodes: RoadNode[],
  edges: RoadEdge[],
): BridgeMarker[] {
  const nodesById = new Map(nodes.map((n) => [n.id, n]))
  const bridges: BridgeMarker[] = []

  const isWaterWorld = (x: number, y: number) => {
    const col = Math.max(0, Math.min(region.fieldCols - 1, Math.floor((x / WORLD_WIDTH) * region.fieldCols)))
    const row = Math.max(0, Math.min(region.fieldRows - 1, Math.floor((y / WORLD_HEIGHT) * region.fieldRows)))
    const cov = region.landCoverField[row * region.fieldCols + col]
    return cov === 'ocean' || cov === 'water_reservoir'
  }

  for (const edge of edges) {
    const a = nodesById.get(edge.from)
    const b = nodesById.get(edge.to)
    if (!a || !b) continue
    // Match the exact quadratic Bezier control point used in TerrainRenderer
    const midX = (a.x + b.x) * 0.5
    const midY = (a.y + b.y) * 0.5
    const bend = edge.roadClass === 'highway' ? 6 : 12
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.max(1, Math.hypot(dx, dy))
    const cx = midX - (dy / len) * bend
    const cy = midY + (dx / len) * bend

    for (const t of [0.35, 0.5, 0.65]) {
      const omt = 1 - t
      const mx = omt * omt * a.x + 2 * omt * t * cx + t * t * b.x
      const my = omt * omt * a.y + 2 * omt * t * cy + t * t * b.y
      if (isWaterWorld(mx, my)) {
        const tx = 2 * omt * (cx - a.x) + 2 * t * (b.x - cx)
        const ty = 2 * omt * (cy - a.y) + 2 * t * (b.y - cy)
        bridges.push({
          id: `bridge_${edge.from}_${edge.to}`,
          x: Number(mx.toFixed(1)),
          y: Number(my.toFixed(1)),
          angleDeg: Number(((Math.atan2(ty, tx) * 180) / Math.PI).toFixed(1)),
        })
        break
      }
    }
  }

  return bridges
}
