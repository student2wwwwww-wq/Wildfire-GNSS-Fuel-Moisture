// Original schematic geography inspired by Santa Barbara County, California.
// All terrain coordinates and parking locations in the game are explicitly simulated.

import type {
  FixedStation,
  GeoCoord,
  LandCoverType,
  RoadEdge,
  RoadNode,
  Vec2,
  WildfireContextZone,
} from '../models/types.ts'

export const WORLD_WIDTH = 1000
export const WORLD_HEIGHT = 640
export const GRID_COLS = 24
export const GRID_ROWS = 15
export const CELL_WIDTH = WORLD_WIDTH / GRID_COLS
export const CELL_HEIGHT = WORLD_HEIGHT / GRID_ROWS
export const CELL_AREA_KM2 = 2.25 // ~1.5 km x 1.5 km cell (~36 km x 22.5 km study region)

// Approximate Santa Barbara County bounding box for coordinate HUD readout
const MIN_LAT = 34.39
const MAX_LAT = 34.57
const MIN_LON = -120.08
const MAX_LON = -119.55

export function worldToGeo(x: number, y: number): GeoCoord {
  const lon = MIN_LON + (x / WORLD_WIDTH) * (MAX_LON - MIN_LON)
  const lat = MAX_LAT - (y / WORLD_HEIGHT) * (MAX_LAT - MIN_LAT)
  return {
    lat: Number(lat.toFixed(4)),
    lon: Number(lon.toFixed(4)),
  }
}

export function worldToCell(x: number, y: number): { col: number; row: number; index: number } {
  const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(x / CELL_WIDTH)))
  const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(y / CELL_HEIGHT)))
  return { col, row, index: row * GRID_COLS + col }
}

export function cellCenter(col: number, row: number): Vec2 {
  return {
    x: (col + 0.5) * CELL_WIDTH,
    y: (row + 0.5) * CELL_HEIGHT,
  }
}

// Coastline curve: Pacific Ocean lies south of this y(x) boundary
export function coastlineY(x: number): number {
  const nx = x / WORLD_WIDTH
  return (
    475 +
    46 * Math.sin(nx * Math.PI * 1.45 - 0.35) +
    22 * Math.cos(nx * Math.PI * 3.1) +
    (nx > 0.65 ? (nx - 0.65) * 95 : 0)
  )
}

// Lake Cachuma-inspired inland reservoir ellipse in north-west valley
export function isReservoir(x: number, y: number): boolean {
  const dx = (x - 245) / 72
  const dy = (y - 108) / 30
  const tilt = 0.25 * dx
  return dx * dx + (dy + tilt) * (dy + tilt) <= 1.0
}

// Santa Ynez Mountain Ridge profile (elevation in meters)
export function elevationAt(x: number, y: number): number {
  if (y >= coastlineY(x)) return 0
  if (isReservoir(x, y)) return 230

  const coastDist = Math.max(0, coastlineY(x) - y)
  // Primary east-west Santa Ynez ridge line centered around y = 215..255
  const ridgeY = 232 - 34 * Math.sin((x / WORLD_WIDTH) * Math.PI * 1.15)
  const ridgeDist = Math.abs(y - ridgeY)
  const ridgeElev = 940 * Math.exp(-(ridgeDist * ridgeDist) / (2 * 76 * 76))

  // Secondary San Rafael foothill rise in the far north-east
  const neElev =
    560 *
    Math.exp(-((x - 790) * (x - 790)) / (2 * 160 * 160) - ((y - 95) * (y - 95)) / (2 * 85 * 85))

  // Western Gaviota ridge peak
  const westElev =
    430 *
    Math.exp(-((x - 125) * (x - 125)) / (2 * 110 * 110) - ((y - 250) * (y - 250)) / (2 * 70 * 70))

  const coastalSlope = Math.min(260, coastDist * 1.25)
  const raw = Math.max(coastalSlope, ridgeElev + neElev + westElev * 0.6)
  return Math.round(Math.min(1340, raw))
}

export function landCoverAt(x: number, y: number): LandCoverType {
  if (y >= coastlineY(x)) return 'ocean'
  if (isReservoir(x, y)) return 'water_reservoir'

  const elev = elevationAt(x, y)
  const coastDist = coastlineY(x) - y

  // Coastal urban belt (Goleta / Santa Barbara / Montecito corridors)
  if (coastDist < 95 && x > 220 && x < 860 && elev < 230) {
    return 'coastal_urban'
  }
  // High rocky ridge crest
  if (elev > 980) {
    return 'ridge_rock'
  }
  // Dense pine/oak forest along shaded northern slopes and high canyons
  if ((elev > 620 && y < 235) || (x > 640 && y < 220 && elev > 460)) {
    return 'dense_forest'
  }
  // Inland Santa Ynez valley grasslands north of the ridge
  if (y < 165 && elev < 430) {
    return 'valley_grass'
  }
  // Dominant Southern California coastal chaparral
  return 'chaparral'
}

// Check if a raw point falls inside a dense residential building block
export function isRestrictedBuildingZone(x: number, y: number): boolean {
  const blocks = [
    { x1: 350, y1: 425, x2: 415, y2: 468 },
    { x1: 560, y1: 448, x2: 630, y2: 488 },
    { x1: 720, y1: 462, x2: 785, y2: 500 },
  ]
  return blocks.some((b) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2)
}

function makeNode(
  id: string,
  name: string,
  subtitle: string,
  kind: RoadNode['kind'],
  x: number,
  y: number,
  canopyDensity: number,
  horizonClearance: number,
  roughAccess = false,
  closed = false,
  closedReason?: string,
): RoadNode {
  const geo = worldToGeo(x, y)
  const cell = worldToCell(x, y)
  return {
    id,
    name,
    subtitle,
    kind,
    x,
    y,
    lat: geo.lat,
    lon: geo.lon,
    elevationM: elevationAt(x, y),
    canopyDensity,
    horizonClearance,
    roughAccess,
    closed,
    closedReason,
    cellCol: cell.col,
    cellRow: cell.row,
  }
}

export function createSantaBarbaraNodes(): RoadNode[] {
  return [
    makeNode('depot_sb', 'Santa Barbara Hub', 'Volunteer fleet staging yard', 'depot', 525, 454, 0.15, 0.92),
    makeNode('gaviota_lot', 'Gaviota Trailhead', 'Western coastal chaparral lot', 'trailhead', 112, 338, 0.42, 0.84, true),
    makeNode('refugio_pass', 'Refugio Ridge Pullout', 'High ridge chaparral turnout', 'highway_overlook', 184, 240, 0.36, 0.90, true),
    makeNode('cachuma_overlook', 'Cachuma Rim Lot', 'North valley oak woodland', 'parking_lot', 330, 128, 0.32, 0.91),
    makeNode('san_marcos_pass', 'San Marcos Pass', 'Highway 154 summit turnout', 'highway_overlook', 442, 212, 0.38, 0.88),
    makeNode('painted_cave', 'Painted Cave Rd', 'Foothill residential cul-de-sac', 'residential', 494, 306, 0.54, 0.76),
    makeNode('goleta_foothills', 'Goleta Foothills', 'Neighborhood park & ride', 'residential', 310, 412, 0.28, 0.89),
    makeNode('ellwood_bluffs', 'Ellwood Bluffs Lot', 'Coastal open-sky lot', 'coastal_lot', 206, 466, 0.20, 0.96),
    makeNode('mission_canyon', 'Mission Canyon', 'Botanic trailhead parking', 'trailhead', 562, 344, 0.62, 0.72),
    makeNode('gibraltar_crest', 'Gibraltar Crest', 'Upper Santa Ynez ridge lookout', 'highway_overlook', 638, 224, 0.30, 0.94, true),
    makeNode('los_prietos', 'Los Prietos Camp', 'Inland backcountry chaparral', 'trailhead', 595, 118, 0.56, 0.78, true),
    makeNode('mono_canyon', 'Mono Creek Basin', 'Northeast pine & chaparral lot', 'trailhead', 776, 122, 0.66, 0.74, true),
    makeNode('romero_canyon', 'Romero Canyon Lot', 'Montecito foothill trailhead', 'trailhead', 748, 326, 0.58, 0.75),
    makeNode('montecito_park', 'Montecito Village', 'Foothill residential lot', 'residential', 694, 434, 0.34, 0.86),
    makeNode('carpinteria_mesa', 'Carpinteria Mesa', 'Eastern coastal bluff lot', 'coastal_lot', 862, 468, 0.24, 0.93),
    makeNode('casitas_pass', 'Casitas Pass Rd', 'East foothill highway shoulder', 'highway_overlook', 892, 302, 0.44, 0.84),
    // Explicitly closed / restricted locations for invalid-placement teaching
    makeNode(
      'closed_divide',
      'Divide Fire Road',
      'Seasonal washout closure',
      'closed_road',
      712,
      204,
      0.50,
      0.80,
      true,
      true,
      'Road closed due to hillside washout — vehicles cannot legally park here.',
    ),
    makeNode(
      'closed_canyon_gate',
      'Rattlesnake Private Gate',
      'Restricted emergency access',
      'closed_road',
      405,
      314,
      0.48,
      0.79,
      false,
      true,
      'Emergency fire-access gate — volunteer parking prohibited.',
    ),
  ]
}

const RAW_EDGES: Array<[string, string, RoadEdge['roadClass']]> = [
  ['ellwood_bluffs', 'gaviota_lot', 'highway'],
  ['ellwood_bluffs', 'goleta_foothills', 'highway'],
  ['goleta_foothills', 'depot_sb', 'highway'],
  ['depot_sb', 'montecito_park', 'highway'],
  ['montecito_park', 'carpinteria_mesa', 'highway'],
  ['gaviota_lot', 'refugio_pass', 'canyon'],
  ['refugio_pass', 'cachuma_overlook', 'canyon'],
  ['cachuma_overlook', 'san_marcos_pass', 'highway'],
  ['san_marcos_pass', 'goleta_foothills', 'highway'],
  ['san_marcos_pass', 'painted_cave', 'canyon'],
  ['painted_cave', 'depot_sb', 'arterial'],
  ['painted_cave', 'closed_canyon_gate', 'canyon'],
  ['closed_canyon_gate', 'goleta_foothills', 'arterial'],
  ['painted_cave', 'mission_canyon', 'arterial'],
  ['depot_sb', 'mission_canyon', 'arterial'],
  ['mission_canyon', 'gibraltar_crest', 'canyon'],
  ['san_marcos_pass', 'gibraltar_crest', 'canyon'],
  ['san_marcos_pass', 'los_prietos', 'canyon'],
  ['cachuma_overlook', 'los_prietos', 'arterial'],
  ['los_prietos', 'mono_canyon', 'trail_road'],
  ['gibraltar_crest', 'los_prietos', 'trail_road'],
  ['gibraltar_crest', 'closed_divide', 'trail_road'],
  ['closed_divide', 'mono_canyon', 'trail_road'],
  ['gibraltar_crest', 'romero_canyon', 'canyon'],
  ['mission_canyon', 'romero_canyon', 'arterial'],
  ['romero_canyon', 'montecito_park', 'arterial'],
  ['romero_canyon', 'casitas_pass', 'canyon'],
  ['mono_canyon', 'casitas_pass', 'trail_road'],
  ['casitas_pass', 'carpinteria_mesa', 'highway'],
]

export function createSantaBarbaraEdges(nodes: RoadNode[]): RoadEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return RAW_EDGES.map(([from, to, roadClass]) => {
    const a = byId.get(from)!
    const b = byId.get(to)!
    return {
      from,
      to,
      roadClass,
      distanceUnits: Math.hypot(b.x - a.x, b.y - a.y),
    }
  })
}

export function createFixedStations(outages?: Record<string, number>): FixedStation[] {
  const defs = [
    {
      id: 'st_sbar',
      code: 'SBAR',
      name: 'Santa Barbara Coastal GNSS-IR',
      x: 472,
      y: 438,
      radiusUnits: 122,
    },
    {
      id: 'st_synez',
      code: 'SYNZ',
      name: 'Santa Ynez Valley Fixed Station',
      x: 278,
      y: 162,
      radiusUnits: 128,
    },
    {
      id: 'st_carp',
      code: 'CRPT',
      name: 'East Foothill Reference Station',
      x: 824,
      y: 416,
      radiusUnits: 120,
    },
  ]
  return defs.map((s) => {
    const geo = worldToGeo(s.x, s.y)
    return {
      ...s,
      lat: geo.lat,
      lon: geo.lon,
      elevationM: elevationAt(s.x, s.y),
      online: true,
      outageAtSimMin: outages?.[s.id],
      statusLabel: 'Online · Fixed GNSS-IR',
    }
  })
}

export function createWildfireContextZones(): WildfireContextZone[] {
  return [
    {
      id: 'wf_west_ridge',
      name: 'Historic West Ridge Burn Scar (Context)',
      year: 2021,
      acres: 16750,
      note: 'Simulated contextual footprint inspired by coastal chaparral fire corridors. Not an ignition forecast.',
      points: [
        { x: 78, y: 278 },
        { x: 158, y: 205 },
        { x: 245, y: 230 },
        { x: 222, y: 315 },
        { x: 132, y: 360 },
      ],
    },
    {
      id: 'wf_central_canyon',
      name: 'Foothill Canyon Perimeter (Context)',
      year: 2017,
      acres: 28400,
      note: 'Historical wildfire context layer only — separates past fire corridors from live fuel moisture.',
      points: [
        { x: 525, y: 218 },
        { x: 668, y: 184 },
        { x: 752, y: 270 },
        { x: 678, y: 365 },
        { x: 548, y: 332 },
      ],
    },
    {
      id: 'wf_east_basin',
      name: 'Backcountry Basin Perimeter (Context)',
      year: 2019,
      acres: 12100,
      note: 'Historical context polygon for situational awareness only.',
      points: [
        { x: 730, y: 76 },
        { x: 878, y: 92 },
        { x: 922, y: 210 },
        { x: 805, y: 248 },
        { x: 718, y: 170 },
      ],
    },
  ]
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x
    const yi = poly[i].y
    const xj = poly[j].x
    const yj = poly[j].y
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi
    if (intersect) inside = !inside
  }
  return inside
}
