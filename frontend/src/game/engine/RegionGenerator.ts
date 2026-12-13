// Unified deterministic procedural U.S. landform and environmental generator.
// Powers both the 5 curated U.S. Campaign Levels and clicking any arbitrary
// coordinate on the U.S. map via a single reproducible algorithm:
//   (lat, lon) -> deterministic seed -> tectonic heightfield & water mask
//   -> biome classification -> connected road graph (MST + canyon loops)
//   -> fixed stations & spatially correlated synthetic moisture field.

import type {
  EnvironmentCell,
  FixedStation,
  GeneratedRegionMetadata,
  GeoCoord,
  LandCoverType,
  LandformArchetype,
  RegionTheme,
  RoadEdge,
  RoadNode,
  SandboxConfig,
  Vec2,
  WildfireContextZone,
} from '../models/types.ts'
import {
  CELL_AREA_KM2,
  GRID_COLS,
  GRID_ROWS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  cellCenter,
  pointInPolygon,
  worldToCell,
} from '../scenarios/santaBarbaraMap.ts'
import {
  computeCellDryingRatePctPerMin,
  syntheticMoistureToSignalShiftDb,
} from './EnvironmentEngine.ts'
import { SeededRng, clamp, fbm2d } from './prng.ts'

export const FIELD_COLS = 40
export const FIELD_ROWS = 26

export interface GeneratedWorldBundle {
  region: GeneratedRegionMetadata
  cells: EnvironmentCell[]
  nodes: RoadNode[]
  edges: RoadEdge[]
  stations: FixedStation[]
  fireZones: WildfireContextZone[]
}

export const LANDFORM_LABELS: Record<LandformArchetype, string> = {
  coastal_chaparral: 'Coastal Mountains & Chaparral',
  alpine_conifer_basin: 'Alpine Lake & Conifer Basin',
  rocky_front_range: 'Front Range Granite Canyons',
  river_gorge_cascades: 'Volcanic Gorge & Rain Shadow',
  sky_island_desert: 'Arid Basin & Sky Islands',
  appalachian_piedmont: 'Rolling Ridges & Pine Valleys',
}

const REGION_THEMES: Record<LandformArchetype, RegionTheme> = {
  coastal_chaparral: {
    landTop: '#D4DFC2',
    landMid: '#E4E0C5',
    landLow: '#EFE8D4',
    contourFill: '#8AA984',
    contourStroke: '#466B58',
    peakLight: '#829B89',
    peakDark: '#476657',
    peakSnow: '#F6F3EB',
    waterMain: '#479DCC',
    waterDeep: '#2C739E',
    treePrimary: '#2A6551',
    treeShadow: '#194B3C',
    shrubPrimary: '#6F9465',
    labelColor: '#1F423B',
  },
  alpine_conifer_basin: {
    landTop: '#CBD6CE',
    landMid: '#D8DFD4',
    landLow: '#E3E5D8',
    contourFill: '#78968C',
    contourStroke: '#385852',
    peakLight: '#8D9FA6',
    peakDark: '#485D66',
    peakSnow: '#FFFFFF',
    waterMain: '#2F88C4',
    waterDeep: '#1A5A8C',
    treePrimary: '#1D5947',
    treeShadow: '#123B32',
    shrubPrimary: '#527E67',
    labelColor: '#183738',
  },
  rocky_front_range: {
    landTop: '#D9CFC2',
    landMid: '#E3D6BF',
    landLow: '#EFE3CA',
    contourFill: '#A28C72',
    contourStroke: '#66523E',
    peakLight: '#9C8D82',
    peakDark: '#594E48',
    peakSnow: '#F8F6F0',
    waterMain: '#4F94BA',
    waterDeep: '#2F6A8E',
    treePrimary: '#2E614B',
    treeShadow: '#1D4434',
    shrubPrimary: '#868D5B',
    labelColor: '#3B2F27',
  },
  river_gorge_cascades: {
    landTop: '#BDD5C4',
    landMid: '#D6DFC0',
    landLow: '#E6DEC1',
    contourFill: '#6B997C',
    contourStroke: '#355F4B',
    peakLight: '#7A8E89',
    peakDark: '#3E524F',
    peakSnow: '#F4F8FA',
    waterMain: '#3887B8',
    waterDeep: '#1E5D85',
    treePrimary: '#1A5A46',
    treeShadow: '#0F3C2F',
    shrubPrimary: '#7B945E',
    labelColor: '#1B3F36',
  },
  sky_island_desert: {
    landTop: '#E5CFAF',
    landMid: '#EED9B7',
    landLow: '#F4E5C8',
    contourFill: '#C2946A',
    contourStroke: '#835436',
    peakLight: '#B07B59',
    peakDark: '#6E4631',
    peakSnow: '#F5E7D3',
    waterMain: '#4E98B5',
    waterDeep: '#2F6F8C',
    treePrimary: '#3B6A4A',
    treeShadow: '#254A33',
    shrubPrimary: '#98995C',
    labelColor: '#563420',
  },
  appalachian_piedmont: {
    landTop: '#C6DAC5',
    landMid: '#D8E3C8',
    landLow: '#E6E9CF',
    contourFill: '#7BA480',
    contourStroke: '#3E6A4C',
    peakLight: '#769682',
    peakDark: '#416152',
    peakSnow: '#E8F0EA',
    waterMain: '#4493BF',
    waterDeep: '#296A91',
    treePrimary: '#236345',
    treeShadow: '#15442F',
    shrubPrimary: '#5D8E62',
    labelColor: '#1D4230',
  },
}

/** Deterministic seed directly derived from a U.S. latitude/longitude pair. */
export function coordinateToSeed(lat: number, lon: number): number {
  const latInt = Math.round(lat * 1000)
  const lonInt = Math.round(lon * 1000)
  const h = (Math.imul(latInt, 73856093) ^ Math.imul(lonInt, 19349663) ^ 0x4a51c3d) >>> 0
  return (h % 899999) + 100000
}

/** Infers realistic U.S. region name, state code, and physiographic landform from (lat, lon). */
export function classifyUsCoordinate(
  lat: number,
  lon: number,
): { name: string; stateCode: string; landform: LandformArchetype; climateNote: string } {
  // 1. Pacific Northwest (Washington / Oregon Cascades & Columbia Basin)
  if (lat >= 42.0 && lon <= -116.9) {
    const stateCode = lat >= 45.9 ? 'WA' : 'OR'
    return {
      name: lon < -121.0 ? 'Cascade West-Slope Gorge' : 'East Cascades Rain-Shadow Basin',
      stateCode,
      landform: 'river_gorge_cascades',
      climateNote: 'Steep marine-to-rain-shadow moisture gradient across volcanic river valleys.',
    }
  }

  // 2. California (Northern Sierra, Central Coast, Southern California Chaparral)
  const inNorthernCa = lat >= 39.0 && lat < 42.0 && lon <= -120.0
  const inCentralSierraCa = lat >= 35.8 && lat < 39.0 && lon <= -120.0 + (39.0 - lat) * 0.85
  const inSouthernCa = lat < 35.8 && lon <= -114.6
  if (inNorthernCa || inCentralSierraCa) {
    if (lat < 37.3 && lon <= -120.4) {
      return {
        name: 'Central Coast Chaparral Range',
        stateCode: 'CA',
        landform: 'coastal_chaparral',
        climateNote: 'Coastal marine layer meeting dry chaparral foothills and oak woodland ridges.',
      }
    }
    return {
      name: lat > 39.8 ? 'Shasta–Lassen Conifer Range' : 'Sierra Nevada Conifer Basin',
      stateCode: 'CA',
      landform: 'alpine_conifer_basin',
      climateNote: 'High-elevation granite ridges and dense pine canopy with strong GNSS multipath.',
    }
  }
  if (inSouthernCa) {
    return {
      name: lat > 34.8 ? 'Central Coast Chaparral Range' : 'Southern California Coastal Foothills',
      stateCode: 'CA',
      landform: 'coastal_chaparral',
      climateNote: 'Coastal marine layer meeting dry Santa Ana / Sundowner chaparral ridges.',
    }
  }

  // 3. Great Basin & Nevada (closes the historical Nevada -> PA gap)
  if (lat >= 35.0 && lat < 42.0 && lon <= -114.05) {
    return {
      name: lat >= 38.5 ? 'Great Basin Sagebrush & Ranges' : 'Mojave & Spring Mountain Sky Islands',
      stateCode: 'NV',
      landform: 'sky_island_desert',
      climateNote: 'Arid basin-and-range corridors separating elevated pinyon-juniper mountain islands.',
    }
  }

  // 4. Southwest Sky Islands & Colorado Plateau (AZ / NM / West TX)
  if (lat < 37.0 && lon <= -103.05) {
    if (lon <= -109.05) {
      return {
        name: 'Mogollon Rim & Sky Islands',
        stateCode: 'AZ',
        landform: 'sky_island_desert',
        climateNote: 'Arid desert valleys surrounding high-elevation ponderosa pine islands with sparse roads.',
      }
    }
    if (lat >= 32.0) {
      return {
        name: 'Southwest Mesa & Pine Islands',
        stateCode: 'NM',
        landform: 'sky_island_desert',
        climateNote: 'High desert plateaus and isolated mountain pine forests with sharp afternoon drying.',
      }
    }
    return {
      name: 'Trans-Pecos & West Texas Basins',
      stateCode: 'TX',
      landform: 'sky_island_desert',
      climateNote: 'Arid West Texas ranges and desert scrub with sparse fixed reference stations.',
    }
  }

  // 5. Rocky Mountains & Intermountain West (ID / UT / MT / WY / CO)
  if (lon <= -102.05) {
    if (lat >= 42.0 && lon <= -111.05) {
      const stateCode = lat >= 45.2 && lon > -114.8 ? 'MT' : 'ID'
      return {
        name: stateCode === 'ID' ? 'Sawtooth & Clearwater Canyons' : 'Northern Rockies Timber Canyons',
        stateCode,
        landform: 'rocky_front_range',
        climateNote: 'Steep rocky canyons restricting low-elevation satellite sky-view and channeling dry winds.',
      }
    }
    if (lat < 42.0 && lon <= -109.05) {
      return {
        name: 'Wasatch & Colorado Plateau',
        stateCode: 'UT',
        landform: 'rocky_front_range',
        climateNote: 'High-relief canyon walls and sage-to-conifer elevation bands with variable sky-view.',
      }
    }
    const stateCode = lat >= 45.0 ? 'MT' : lat >= 41.0 ? 'WY' : 'CO'
    return {
      name:
        stateCode === 'CO'
          ? 'Front Range Granite Canyons'
          : stateCode === 'WY'
            ? 'Greater Yellowstone Plateau'
            : 'Northern Rockies Timber Canyons',
      stateCode,
      landform: 'rocky_front_range',
      climateNote: 'Steep rocky canyons restricting low-elevation satellite sky-view and channeling dry winds.',
    }
  }

  // 6. Central Plains, Texas, Gulf Coast & Interior Highlands (lon in (-102.05, -88.5])
  if (lon <= -88.5) {
    if (lat < 33.0) {
      if (lon <= -94.0) {
        return {
          name: lon <= -96.5 ? 'Edwards Plateau & Hill Country' : 'East Texas Piney Woods',
          stateCode: 'TX',
          landform: 'appalachian_piedmont',
          climateNote: 'Broad limestone hills and wooded corridors requiring rapid vehicle coverage sweeps.',
        }
      }
      if (lon <= -91.0 || lat < 31.0) {
        return {
          name: 'Gulf Coastal Bayou & Pinewoods',
          stateCode: 'LA',
          landform: 'appalachian_piedmont',
          climateNote: 'Lowland pine flatwoods and coastal marsh corridors with rapid afternoon humidity swings.',
        }
      }
      return {
        name: 'Lower Mississippi Pine Belt',
        stateCode: 'MS',
        landform: 'appalachian_piedmont',
        climateNote: 'Rolling pine-hardwood uplands and river valleys requiring wide volunteer sweeps.',
      }
    }
    if (lat < 37.0) {
      if (lon <= -94.5) {
        return {
          name: 'Cross Timbers & Osage Hills',
          stateCode: 'OK',
          landform: 'appalachian_piedmont',
          climateNote: 'Oak-savanna transition and dry grassland corridors exposed to plains wind shifts.',
        }
      }
      if (lon <= -90.0) {
        return {
          name: 'Ozark & Ouachita Highlands',
          stateCode: 'AR',
          landform: 'appalachian_piedmont',
          climateNote: 'Forested highland ridges and narrow river hollows across the Interior Highlands.',
        }
      }
      return {
        name: 'Mississippi Alluvial Uplands',
        stateCode: 'MS',
        landform: 'appalachian_piedmont',
        climateNote: 'Wooded upland ridges and river corridors across the Mid-South.',
      }
    }
    if (lat < 40.0) {
      const stateCode = lon <= -94.6 ? 'KS' : 'MO'
      return {
        name: stateCode === 'KS' ? 'Flint Hills & Central Plains' : 'Ozark Border & River Bluffs',
        stateCode,
        landform: 'appalachian_piedmont',
        climateNote: 'Rolling tallgrass and wooded river bluffs requiring broad corridor sweeps.',
      }
    }
    if (lat < 43.0) {
      const stateCode = lon <= -96.0 ? 'NE' : 'IA'
      return {
        name: stateCode === 'NE' ? 'Sandhills & Platte Valley' : 'Upper Midwest Loess Hills',
        stateCode,
        landform: 'appalachian_piedmont',
        climateNote: 'Broad upland ridges and wooded river valleys requiring rapid commuter coverage.',
      }
    }
    if (lon <= -96.5) {
      const stateCode = lat >= 45.9 ? 'ND' : 'SD'
      return {
        name: stateCode === 'SD' ? 'Black Hills & Northern Plains' : 'Northern Prairie Uplands',
        stateCode,
        landform: 'appalachian_piedmont',
        climateNote: 'Wind-swept plains and forested upland islands with wide station spacing.',
      }
    }
    return {
      name: 'Boundary Waters Boreal Lakes',
      stateCode: 'MN',
      landform: 'alpine_conifer_basin',
      climateNote: 'Glacial lakes and dense northern conifer forests with strong canopy signal attenuation.',
    }
  }

  // 7. Great Lakes & Ohio Valley (lon in (-88.5, -80.5] and lat >= 37.0)
  if (lon <= -80.5 && lat >= 37.0) {
    if (lat >= 41.7 && lon > -87.0 && lon <= -82.4) {
      return {
        name: 'Great Lakes Pine Barrens',
        stateCode: 'MI',
        landform: 'alpine_conifer_basin',
        climateNote: 'Lake-effect timberlands and jack-pine barrens with dense seasonal needle cover.',
      }
    }
    if (lon <= -87.5) {
      return {
        name: lat >= 42.5 ? 'Driftless Pine & Oak Ridges' : 'Midwest Prairie & River Corridor',
        stateCode: lat >= 42.5 ? 'WI' : 'IL',
        landform: 'appalachian_piedmont',
        climateNote: 'Wooded river corridors and agricultural-forest interfaces across the Midwest.',
      }
    }
    if (lon <= -84.8) {
      return {
        name: 'Wabash & Lake Michigan Basin',
        stateCode: 'IN',
        landform: 'appalachian_piedmont',
        climateNote: 'Mixed hardwood valleys and lowland corridors with commuter road networks.',
      }
    }
    if (lat < 39.0) {
      return {
        name: 'Cumberland Plateau & Ridges',
        stateCode: 'KY',
        landform: 'appalachian_piedmont',
        climateNote: 'Steep Appalachian hollows and dense mixed-oak ridges.',
      }
    }
    return {
      name: 'Western Appalachian Foothills',
      stateCode: 'OH',
      landform: 'appalachian_piedmont',
      climateNote: 'Rolling hardwood foothills and broad valley road corridors.',
    }
  }

  // 8. Southeastern U.S. (lon > -88.5 and lat < 37.0)
  if (lat < 37.0) {
    if (lat < 31.0 && lon > -87.6) {
      return {
        name: 'Southeastern Pine Flatwoods',
        stateCode: 'FL',
        landform: 'appalachian_piedmont',
        climateNote: 'Sandy pine flatwoods and palmetto scrub with rapid surface fuel drying.',
      }
    }
    if (lon <= -85.0 && lat < 35.0) {
      return {
        name: 'Gulf Coastal Pine Belt',
        stateCode: 'AL',
        landform: 'appalachian_piedmont',
        climateNote: 'Rolling pine-oak uplands and Gulf coastal plain timber corridors.',
      }
    }
    if (lon <= -81.0 && lat < 35.0) {
      return {
        name: 'Piedmont & Longleaf Pine Belt',
        stateCode: 'GA',
        landform: 'appalachian_piedmont',
        climateNote: 'Southern Piedmont ridges and longleaf pine corridors with high seasonal fuel loads.',
      }
    }
    if (lat < 35.0) {
      return {
        name: 'Carolina Sandhills & Coastal Plain',
        stateCode: 'SC',
        landform: 'appalachian_piedmont',
        climateNote: 'Coastal plain pine forests and sandhill ridges requiring distributed sampling.',
      }
    }
    if (lon <= -84.3) {
      return {
        name: 'Cumberland & Smoky Foothills',
        stateCode: 'TN',
        landform: 'appalachian_piedmont',
        climateNote: 'Forested Appalachian ridges and steep valleys with strong canopy attenuation.',
      }
    }
    if (lat < 36.6) {
      return {
        name: 'Blue Ridge & Piedmont Ridges',
        stateCode: 'NC',
        landform: 'appalachian_piedmont',
        climateNote: 'Rolling forested ridges and winding river valleys with dense deciduous/pine canopy.',
      }
    }
    return {
      name: 'Blue Ridge & Shenandoah Ridges',
      stateCode: 'VA',
      landform: 'appalachian_piedmont',
      climateNote: 'Appalachian hardwood ridges and valley corridors with variable canopy moisture.',
    }
  }

  // 9. Mid-Atlantic & Northeast (lon > -80.5 and lat >= 37.0)
  if (lat < 39.6) {
    const stateCode = lat < 38.8 && lon <= -77.0 ? 'VA' : 'MD'
    return {
      name: 'Chesapeake & Blue Ridge Foothills',
      stateCode,
      landform: 'appalachian_piedmont',
      climateNote: 'Wooded piedmont ridges and dense suburban-forest interfaces.',
    }
  }
  if (lat < 41.0 && lon > -75.5) {
    return {
      name: 'Atlantic Coastal Pine Barrens',
      stateCode: 'NJ',
      landform: 'appalachian_piedmont',
      climateNote: 'Sandy pitch-pine barrens with rapid post-rain surface fuel drying.',
    }
  }
  if (lat < 42.0 && lon <= -75.0) {
    return {
      name: 'Appalachian Ridge & Valley',
      stateCode: 'PA',
      landform: 'appalachian_piedmont',
      climateNote: 'Parallel forested ridges and valley highways with seasonal leaf-off shifts.',
    }
  }
  if (lat < 45.0 && lon <= -73.3) {
    return {
      name: 'Adirondack & Catskill Uplands',
      stateCode: 'NY',
      landform: 'appalachian_piedmont',
      climateNote: 'Northern hardwood and spruce-fir mountain basins with scattered road corridors.',
    }
  }
  if (lat >= 43.0 && lon > -71.1) {
    return {
      name: 'Northern Appalachian Timberlands',
      stateCode: 'ME',
      landform: 'appalachian_piedmont',
      climateNote: 'Expansive boreal spruce-fir ridges and remote timber access roads.',
    }
  }
  return {
    name: 'New England Forested Uplands',
    stateCode: 'MA',
    landform: 'appalachian_piedmont',
    climateNote: 'Rolling pine-hardwood hills and dense commuter road networks.',
  }
}

export function regionWorldToGeo(region: GeneratedRegionMetadata, x: number, y: number): GeoCoord {
  const lon = region.minLon + (x / WORLD_WIDTH) * (region.maxLon - region.minLon)
  const lat = region.maxLat - (y / WORLD_HEIGHT) * (region.maxLat - region.minLat)
  return {
    lat: Number(lat.toFixed(4)),
    lon: Number(lon.toFixed(4)),
  }
}

export function sampleRegionElevation(region: GeneratedRegionMetadata, x: number, y: number): number {
  const col = clamp(Math.floor((x / WORLD_WIDTH) * region.fieldCols), 0, region.fieldCols - 1)
  const row = clamp(Math.floor((y / WORLD_HEIGHT) * region.fieldRows), 0, region.fieldRows - 1)
  return region.elevationField[row * region.fieldCols + col] ?? 0
}

export function sampleRegionLandCover(region: GeneratedRegionMetadata, x: number, y: number): LandCoverType {
  const col = clamp(Math.floor((x / WORLD_WIDTH) * region.fieldCols), 0, region.fieldCols - 1)
  const row = clamp(Math.floor((y / WORLD_HEIGHT) * region.fieldRows), 0, region.fieldRows - 1)
  return region.landCoverField[row * region.fieldCols + col] ?? 'chaparral'
}

export function isPointInRegionBuilding(region: GeneratedRegionMetadata, x: number, y: number): boolean {
  return region.buildingBlocks.some((b) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2)
}

interface TectonicModel {
  elevation: (x: number, y: number) => number
  waterKind: (x: number, y: number) => 'ocean' | 'water_reservoir' | null
  landCover: (x: number, y: number, elev: number) => LandCoverType
  waterPolygons: string[]
  riverPaths: string[]
  waterLabel?: { x: number; y: number; text: string }
  regionLabels: Array<{ x: number; y: number; text: string; light?: boolean }>
  baseMoistureBias: (x: number, y: number, cover: LandCoverType) => number
  stationAnchors: Array<{ code: string; name: string; x: number; y: number }>
  nodeNamePool: string[]
  climateNote: string
}

function buildTectonicModel(
  landform: LandformArchetype,
  seed: number,
  regionName: string,
  stateCode: string,
): TectonicModel {
  const rng = new SeededRng(seed ^ 0x2c1b3c6d)
  const phase = rng.range(0, Math.PI * 2)

  if (landform === 'coastal_chaparral') {
    const coastY = (x: number) => {
      const nx = x / WORLD_WIDTH
      return (
        475 +
        42 * Math.sin(nx * Math.PI * 1.45 - 0.35 + (seed % 7) * 0.05) +
        18 * Math.cos(nx * Math.PI * 3.1) +
        (nx > 0.65 ? (nx - 0.65) * 90 : 0)
      )
    }
    const inRes = (x: number, y: number) => {
      const dx = (x - 245) / 72
      const dy = (y - 108) / 29
      return dx * dx + (dy + 0.22 * dx) * (dy + 0.22 * dx) <= 1
    }
    const coastPts = [`M 0 ${WORLD_HEIGHT + 20}`]
    for (let x = 0; x <= WORLD_WIDTH; x += 20) coastPts.push(`L ${x} ${coastY(x).toFixed(1)}`)
    coastPts.push(`L ${WORLD_WIDTH} ${WORLD_HEIGHT + 20} Z`)

    const resPts: string[] = []
    for (let a = 0; a < 24; a++) {
      const t = (a / 24) * Math.PI * 2
      const rx = 245 + Math.cos(t) * 70
      const ry = 108 + Math.sin(t) * 27 - Math.cos(t) * 14
      resPts.push(`${a === 0 ? 'M' : 'L'} ${rx.toFixed(1)} ${ry.toFixed(1)}`)
    }
    resPts.push('Z')

    return {
      waterKind: (x, y) => (y >= coastY(x) ? 'ocean' : inRes(x, y) ? 'water_reservoir' : null),
      elevation: (x, y) => {
        if (y >= coastY(x)) return 0
        if (inRes(x, y)) return 230
        const ridgeY = 232 - 34 * Math.sin((x / WORLD_WIDTH) * Math.PI * 1.15)
        const ridge = 920 * Math.exp(-Math.pow(y - ridgeY, 2) / (2 * 78 * 78))
        const ne = 540 * Math.exp(-Math.pow(x - 790, 2) / (2 * 160 * 160) - Math.pow(y - 95, 2) / (2 * 85 * 85))
        const noise = (fbm2d((x / WORLD_WIDTH) * 4, (y / WORLD_HEIGHT) * 3, seed, 3) - 0.5) * 190
        return Math.round(clamp(Math.max(coastY(x) - y, ridge + ne) + noise, 20, 1340))
      },
      landCover: (x, y, elev) => {
        if (y >= coastY(x)) return 'ocean'
        if (inRes(x, y)) return 'water_reservoir'
        if (coastY(x) - y < 95 && x > 220 && x < 860 && elev < 240) return 'coastal_urban'
        if (elev > 960) return 'ridge_rock'
        if (elev > 610 && y < 240) return 'dense_forest'
        if (y < 165 && elev < 420) return 'valley_grass'
        return 'chaparral'
      },
      waterPolygons: [coastPts.join(' '), resPts.join(' ')],
      riverPaths: [
        'M 480 218 Q 496 290 525 360 T 518 485',
        'M 640 165 Q 675 240 715 340 T 728 505',
      ],
      waterLabel: { x: 110, y: 585, text: 'PACIFIC OCEAN' },
      regionLabels: [
        { x: 350, y: 175, text: 'SANTA YNEZ MOUNTAINS' },
        { x: 205, y: 112, text: 'CACHUMA', light: true },
        { x: 690, y: 88, text: 'LOS PADRES BACKCOUNTRY' },
        { x: 345, y: 405, text: 'COASTAL FOOTHILLS' },
      ],
      baseMoistureBias: (_x, y, cover) =>
        (cover === 'dense_forest' ? 103 : cover === 'coastal_urban' ? 100 : cover === 'chaparral' ? 91 : 88) +
        (y > 380 ? 7 : 0),
      stationAnchors: [
        { code: 'SBAR', name: 'Coastal Fixed GNSS-IR', x: 472, y: 438 },
        { code: 'SYNZ', name: 'Inland Valley Station', x: 278, y: 162 },
        { code: 'CRPT', name: 'East Foothill Station', x: 824, y: 416 },
      ],
      nodeNamePool: [
        'Gaviota Trailhead', 'Refugio Ridge', 'Cachuma Rim Lot', 'San Marcos Pass',
        'Painted Cave Rd', 'Goleta Foothills', 'Ellwood Bluffs', 'Mission Canyon',
        'Gibraltar Crest', 'Los Prietos Camp', 'Mono Creek Basin', 'Romero Canyon',
        'Montecito Village', 'Carpinteria Mesa', 'Casitas Pass Rd', 'Divide Fire Road',
      ],
      climateNote: 'Coastal marine layer fading sharply across dry interior chaparral ridges.',
    }
  }

  if (landform === 'alpine_conifer_basin') {
    const lakeCx = 495 + rng.range(-30, 30)
    const lakeCy = 315 + rng.range(-25, 25)
    const inLake = (x: number, y: number) => {
      const dx = (x - lakeCx) / 118
      const dy = (y - lakeCy) / 92
      const wobble = 0.14 * Math.sin(Math.atan2(dy, dx) * 3 + phase)
      return dx * dx + dy * dy <= (1 + wobble) * (1 + wobble)
    }
    const lakePts: string[] = []
    for (let a = 0; a < 36; a++) {
      const t = (a / 36) * Math.PI * 2
      const r = 1 + 0.14 * Math.sin(t * 3 + phase)
      lakePts.push(`${a === 0 ? 'M' : 'L'} ${(lakeCx + Math.cos(t) * 118 * r).toFixed(1)} ${(lakeCy + Math.sin(t) * 92 * r).toFixed(1)}`)
    }
    lakePts.push('Z')

    return {
      waterKind: (x, y) => (inLake(x, y) ? 'water_reservoir' : null),
      elevation: (x, y) => {
        if (inLake(x, y)) return 1897
        const distLake = Math.hypot((x - lakeCx) / 1.15, y - lakeCy)
        const rimElev = 1910 + Math.min(980, Math.max(0, distLake - 85) * 3.1)
        const noise = (fbm2d((x / WORLD_WIDTH) * 4.2, (y / WORLD_HEIGHT) * 3.2, seed, 3) - 0.45) * 320
        return Math.round(clamp(rimElev + noise, 1898, 2980))
      },
      landCover: (x, y, elev) => {
        if (inLake(x, y)) return 'water_reservoir'
        if (elev > 2680) return 'ridge_rock'
        if (elev < 2040 && y > lakeCy + 60) return 'coastal_urban'
        if (elev > 2120) return 'dense_forest'
        return 'chaparral'
      },
      waterPolygons: [lakePts.join(' ')],
      riverPaths: [
        `M ${lakeCx - 115} ${lakeCy - 30} Q 240 240 40 210`,
        `M ${lakeCx + 10} ${lakeCy + 95} Q 520 520 560 635`,
      ],
      waterLabel: { x: lakeCx - 48, y: lakeCy + 4, text: 'ALPINE BASIN' },
      regionLabels: [
        { x: 115, y: 120, text: 'DESOLATION CREST' },
        { x: 720, y: 125, text: 'CARSON RANGE' },
        { x: 145, y: 555, text: 'ELDORADO TIMBER' },
        { x: 745, y: 540, text: 'SIERRA SUMMITS' },
      ],
      baseMoistureBias: (_x, _y, cover) =>
        cover === 'dense_forest' ? 98 : cover === 'ridge_rock' ? 84 : 92,
      stationAnchors: [
        { code: 'TAHO', name: 'North Shore Fixed GNSS', x: lakeCx - 10, y: lakeCy - 125 },
        { code: 'SLKT', name: 'South Basin Reference', x: lakeCx + 28, y: lakeCy + 135 },
        { code: 'TRKE', name: 'West Pass Station', x: 190, y: 235 },
      ],
      nodeNamePool: [
        'Emerald Bay Overlook', 'Echo Summit Lot', 'Donner Pass Turnout', 'Spooner Summit',
        'Fallen Leaf Trailhead', 'Mount Rose Pullout', 'Meeks Bay Marina', 'Rubicon Peak Rd',
        'Barker Pass Lot', 'Ward Canyon', 'Kings Beach Park', 'Zephyr Cove Lot',
        'Luther Pass', 'Brockway Summit', 'Granite Chief Spur', 'Closed Snow-Slide Rd',
      ],
      climateNote: 'High-alpine conifer canopy causes heavy GNSS multipath; roof-rack helical antennas shine.',
    }
  }

  if (landform === 'rocky_front_range') {
    return {
      waterKind: (x, y) => {
        const dx = (x - 790) / 52
        const dy = (y - 455) / 28
        return dx * dx + dy * dy <= 1 ? 'water_reservoir' : null
      },
      elevation: (x, y) => {
        // Dramatic W -> E escarpment dropping from Continental Divide to Plains
        const nx = x / WORLD_WIDTH
        const mountainWall = 3150 - nx * 1550
        // Steep east-west canyon cuts across x=220..650
        const canyon1 = 360 * Math.exp(-Math.pow(y - (180 + 25 * Math.sin(nx * 6)), 2) / (2 * 30 * 30)) * (nx < 0.72 ? 1 : 0)
        const canyon2 = 390 * Math.exp(-Math.pow(y - (410 - 20 * Math.cos(nx * 5)), 2) / (2 * 34 * 34)) * (nx < 0.72 ? 1 : 0)
        const noise = (fbm2d(nx * 4.5, (y / WORLD_HEIGHT) * 3.5, seed, 3) - 0.5) * 280
        return Math.round(clamp(mountainWall - canyon1 - canyon2 + noise, 1580, 3380))
      },
      landCover: (x, y, elev) => {
        const dx = (x - 790) / 52
        const dy = (y - 455) / 28
        if (dx * dx + dy * dy <= 1) return 'water_reservoir'
        if (elev > 2760) return 'ridge_rock'
        if (elev > 2180) return 'dense_forest'
        if (x > 740 && y > 220 && y < 440) return 'coastal_urban'
        if (x > 730) return 'valley_grass'
        return 'chaparral'
      },
      waterPolygons: [
        'M 738 455 A 52 28 0 1 0 842 455 A 52 28 0 1 0 738 455 Z',
      ],
      riverPaths: [
        'M 25 182 Q 260 198 510 175 T 990 195',
        'M 20 412 Q 290 392 540 415 T 990 445',
      ],
      waterLabel: { x: 756, y: 459, text: 'RESERVOIR' },
      regionLabels: [
        { x: 58, y: 82, text: 'CONTINENTAL DIVIDE' },
        { x: 350, y: 295, text: 'GRANITE GORGE CORRIDOR' },
        { x: 755, y: 120, text: 'FRONT RANGE PLAINS' },
        { x: 260, y: 550, text: 'PONDEROSA FOOTHILLS' },
      ],
      baseMoistureBias: (x, _y, cover) =>
        (cover === 'ridge_rock' ? 84 : cover === 'dense_forest' ? 92 : 86) - (x > 650 ? 4 : 0),
      stationAnchors: [
        { code: 'BLDR', name: 'Foothills Plains Station', x: 760, y: 315 },
        { code: 'NEDR', name: 'High Divide Reference', x: 185, y: 290 },
        { code: 'LYNS', name: 'North Valley Station', x: 735, y: 128 },
      ],
      nodeNamePool: [
        'Flagstaff Summit', 'Boulder Canyon Pullout', 'Nederland Trailhead', 'Left Hand Canyon',
        'Coal Creek Overlook', 'Gold Hill Turnout', 'Eldorado Springs Lot', 'Gross Reservoir Rim',
        'Ward Alpine Lot', 'Jamestown Gulch', 'Lyons Gateway', 'Chautauqua Park',
        'Peak-to-Peak Hwy', 'Magnolia Ridge', 'Sugarloaf Saddle', 'Rockslide Closure',
      ],
      climateNote: 'Deep granite canyons block low-angle satellites; Canyon Pickup excels under steep walls.',
    }
  }

  if (landform === 'river_gorge_cascades') {
    const riverY = (x: number) =>
      315 + 48 * Math.sin((x / WORLD_WIDTH) * Math.PI * 2.1 + 0.4) + 18 * Math.cos((x / WORLD_WIDTH) * Math.PI * 4)
    const riverHalfW = (x: number) => 22 + 8 * Math.sin((x / WORLD_WIDTH) * Math.PI * 1.5)
    const inRiver = (x: number, y: number) => Math.abs(y - riverY(x)) <= riverHalfW(x)

    const topPts: string[] = []
    const botPts: string[] = []
    for (let x = 0; x <= WORLD_WIDTH; x += 20) {
      const cy = riverY(x)
      const hw = riverHalfW(x)
      topPts.push(`${x},${(cy - hw).toFixed(1)}`)
      botPts.unshift(`${x},${(cy + hw).toFixed(1)}`)
    }
    const riverPoly = `M ${topPts[0]} L ${topPts.slice(1).join(' L ')} L ${botPts.join(' L ')} Z`

    return {
      waterKind: (x, y) => (inRiver(x, y) ? 'water_reservoir' : null),
      elevation: (x, y) => {
        if (inRiver(x, y)) return 45
        const distRiv = Math.abs(y - riverY(x))
        // Cascade Crest north-south volcano ridge near x=430
        const crest = 640 * Math.exp(-Math.pow(x - 430, 2) / (2 * 135 * 135))
        const walls = Math.min(920, distRiv * 3.4)
        const noise = (fbm2d((x / WORLD_WIDTH) * 4, (y / WORLD_HEIGHT) * 3.2, seed, 3) - 0.45) * 260
        return Math.round(clamp(walls + crest + noise, 65, 1850))
      },
      landCover: (x, y, elev) => {
        if (inRiver(x, y)) return 'water_reservoir'
        if (elev > 1420) return 'ridge_rock'
        // Rain shadow: lush dense forest west of Cascade crest (x < 520), dry chaparral/grass east!
        if (x < 520) return elev > 340 ? 'dense_forest' : 'chaparral'
        return elev > 980 ? 'dense_forest' : x > 740 ? 'valley_grass' : 'chaparral'
      },
      waterPolygons: [riverPoly],
      riverPaths: [
        'M 380 15 Q 405 140 430 285',
        'M 640 625 Q 610 490 585 355',
      ],
      waterLabel: { x: 430, y: 318, text: 'COLUMBIA GORGE' },
      regionLabels: [
        { x: 85, y: 112, text: 'WET DOUGLAS FIR SLOPE' },
        { x: 675, y: 108, text: 'EAST RAIN SHADOW' },
        { x: 115, y: 550, text: 'CASCADE CREST' },
        { x: 700, y: 552, text: 'DRY SAGE STEPPE' },
      ],
      // Extreme W -> E rain shadow moisture transition!
      baseMoistureBias: (x, _y, cover) => {
        const rainShadowDrop = (x / WORLD_WIDTH) * 28
        const base = cover === 'dense_forest' ? 116 : 104
        return clamp(base - rainShadowDrop, 72, 122)
      },
      stationAnchors: [
        { code: 'HOOD', name: 'River Valley Station', x: 520, y: 392 },
        { code: 'CSCD', name: 'West Gorge Reference', x: 185, y: 245 },
        { code: 'DALL', name: 'East Basin Station', x: 855, y: 350 },
      ],
      nodeNamePool: [
        'Crown Point Overlook', 'Multnomah Trailhead', 'Dog Mountain Lot', 'Bridge of the Gods',
        'Hood River Bluffs', 'White Salmon Ridge', 'Rowena Crest', 'Mosier Plateau',
        'Larch Mountain Rd', 'Lost Lake Spur', 'Bingen Marina', 'Trout Lake Pass',
        'Klickitat Rim', 'Lyle Overlook', 'Defiance Peak Rd', 'Landslide Closure',
      ],
      climateNote: 'Extreme west-to-east rain shadow shifts fuel moisture sharply across the gorge.',
    }
  }

  if (landform === 'sky_island_desert') {
    const islands = [
      { x: 245, y: 215, r: 105, h: 1280 },
      { x: 660, y: 190, r: 115, h: 1380 },
      { x: 515, y: 465, r: 100, h: 1190 },
    ]
    return {
      waterKind: (x, y) => {
        const dx = (x - 845) / 42
        const dy = (y - 445) / 22
        return dx * dx + dy * dy <= 1 ? 'water_reservoir' : null
      },
      elevation: (x, y) => {
        let elev = 1080
        for (const isl of islands) {
          const d2 = Math.pow(x - isl.x, 2) + Math.pow(y - isl.y, 2)
          elev += isl.h * Math.exp(-d2 / (2 * isl.r * isl.r))
        }
        const noise = (fbm2d((x / WORLD_WIDTH) * 3.8, (y / WORLD_HEIGHT) * 3.0, seed, 3) - 0.5) * 190
        return Math.round(clamp(elev + noise, 980, 2650))
      },
      landCover: (x, y, elev) => {
        const dx = (x - 845) / 42
        const dy = (y - 445) / 22
        if (dx * dx + dy * dy <= 1) return 'water_reservoir'
        if (elev > 2240) return 'ridge_rock'
        if (elev > 1760) return 'dense_forest'
        if (elev > 1340) return 'chaparral'
        return 'valley_grass'
      },
      waterPolygons: ['M 803 445 A 42 22 0 1 0 887 445 A 42 22 0 1 0 803 445 Z'],
      riverPaths: ['M 60 365 Q 310 340 530 315 T 955 375'],
      waterLabel: { x: 816, y: 448, text: 'CANYON LAKE' },
      regionLabels: [
        { x: 160, y: 132, text: 'WEST MESA SKY ISLAND' },
        { x: 575, y: 110, text: 'MOGOLLON RIM PINES' },
        { x: 430, y: 545, text: 'SOUTH PINE ISLAND' },
        { x: 115, y: 490, text: 'ARID SONORAN BASIN' },
      ],
      baseMoistureBias: (_x, _y, cover) =>
        cover === 'dense_forest' ? 92 : cover === 'chaparral' ? 84 : 79,
      stationAnchors: [
        { code: 'PYSN', name: 'Rim Gateway Station', x: 415, y: 318 },
        { code: 'GLOB', name: 'East Desert Reference', x: 830, y: 365 },
        { code: 'VRDE', name: 'West Basin Station', x: 145, y: 395 },
      ],
      nodeNamePool: [
        'Mogollon Rim Overlook', 'Pine Top Trailhead', 'Tonto Creek Pullout', 'Canyon Wash Lot',
        'Sycamore Mesa', 'Ponderosa Saddle', 'Juniper Flats', 'Red Rock Turnout',
        'Mazatzal Pass', 'Fossil Creek Lot', 'Roosevelt Overlook', 'Saguaro Wash',
        'Control Road Spur', 'Highline Trailhead', 'Apache Crest', 'Monsoon Washout',
      ],
      climateNote: 'Sparse desert corridors between elevated pine Sky Islands reward high-efficiency scouts.',
    }
  }

  // Default: appalachian_piedmont (Blue Ridge / Ozarks / Southeast Pine Barrens / Eastern US)
  const riverPathY = (x: number) => 360 + 85 * Math.sin((x / WORLD_WIDTH) * Math.PI * 1.6 + phase * 0.4)
  return {
    waterKind: (x, y) => (Math.abs(y - riverPathY(x)) < 14 ? 'water_reservoir' : null),
    elevation: (x, y) => {
      // Parallel NE-SW rolling ridges
      const diag = (x * 0.65 + y * 0.76) / 145
      const ridges = 320 * (0.5 + 0.5 * Math.sin(diag * Math.PI + phase))
      const noise = fbm2d((x / WORLD_WIDTH) * 4.0, (y / WORLD_HEIGHT) * 3.0, seed, 3) * 460
      return Math.round(clamp(220 + ridges + noise, 180, 1180))
    },
    landCover: (x, y, elev) => {
      if (Math.abs(y - riverPathY(x)) < 14) return 'water_reservoir'
      if (elev > 980) return 'ridge_rock'
      if (elev > 560) return 'dense_forest'
      if (elev < 370 && x > 320 && x < 720) return 'coastal_urban'
      return 'chaparral'
    },
    waterPolygons: [],
    riverPaths: [
      `M 0 ${riverPathY(0).toFixed(1)} Q 250 ${riverPathY(250).toFixed(1)} 500 ${riverPathY(500).toFixed(1)} T 1000 ${riverPathY(1000).toFixed(1)}`,
    ],
    regionLabels: [
      { x: 165, y: 120, text: `${regionName.toUpperCase().slice(0, 22)}` },
      { x: 640, y: 165, text: `${stateCode} UPLAND RIDGES` },
      { x: 320, y: 525, text: 'FORESTED VALLEY CORRIDOR' },
    ],
    baseMoistureBias: (_x, _y, cover) =>
      cover === 'dense_forest' ? 102 : cover === 'coastal_urban' ? 98 : 91,
    stationAnchors: [
      { code: `${stateCode}01`, name: `${stateCode} Valley Reference`, x: 465, y: 315 },
      { code: `${stateCode}02`, name: 'West Ridge Station', x: 195, y: 425 },
      { code: `${stateCode}03`, name: 'East Basin Station', x: 805, y: 220 },
    ],
    nodeNamePool: [
      'Blue Ridge Overlook', 'Timber Gap Lot', 'Hollow Creek Trailhead', 'Pine Crest Turnout',
      'Valley Park & Ride', 'Bald Knob Saddle', 'Cedar Bluff Lot', 'Hawksbill Spur',
      'River Bend Pullout', 'Laurel Fork Trailhead', 'Oak Ridge Rd', 'Meadow Gap',
      'Hemlock Basin', 'Piedmont Station Lot', 'Fire Tower Spur', 'Washout Gate',
    ],
    climateNote: `Synthesized ${stateCode} terrain (${regionName}) using deterministic elevation and biome gradients.`,
  }
}

/**
 * Generates an entire playable region (heightfield, terrain artwork metadata,
 * 24x15 environmental grid, 16 connected road/parking nodes, 3 fixed stations,
 * wildfire context zones) deterministically from (landform, centerLat, centerLon, seed).
 */
export function generateRegionWorld(params: {
  name: string
  stateCode: string
  landform: LandformArchetype
  centerLat: number
  centerLon: number
  seed: number
  vegetationPattern?: SandboxConfig['vegetationPattern']
  satScale?: number
  stationOutages?: Record<string, number>
}): GeneratedWorldBundle {
  const {
    name,
    stateCode,
    landform,
    centerLat,
    centerLon,
    seed,
    vegetationPattern = 'chaparral_gradient',
    satScale = 1.0,
    stationOutages,
  } = params

  const minLat = Number((centerLat - 0.095).toFixed(4))
  const maxLat = Number((centerLat + 0.095).toFixed(4))
  const minLon = Number((centerLon - 0.26).toFixed(4))
  const maxLon = Number((centerLon + 0.26).toFixed(4))

  const model = buildTectonicModel(landform, seed, name, stateCode)
  const rng = new SeededRng(seed ^ 0x6f4a9b1)

  // 1. Sample 40x26 elevation & land-cover fields
  const elevationField: number[] = []
  const landCoverField: LandCoverType[] = []
  let minElev = Infinity
  let maxElev = -Infinity

  for (let r = 0; r < FIELD_ROWS; r++) {
    for (let c = 0; c < FIELD_COLS; c++) {
      const x = ((c + 0.5) / FIELD_COLS) * WORLD_WIDTH
      const y = ((r + 0.5) / FIELD_ROWS) * WORLD_HEIGHT
      const elev = model.elevation(x, y)
      const cover = model.landCover(x, y, elev)
      elevationField.push(elev)
      landCoverField.push(cover)
      if (cover !== 'ocean' && cover !== 'water_reservoir') {
        if (elev < minElev) minElev = elev
        if (elev > maxElev) maxElev = elev
      }
    }
  }
  if (!Number.isFinite(minElev)) {
    minElev = 0
    maxElev = 1000
  }

  // 2. Place 2.5D peak markers on local topographic maxima
  const peakMarkers: GeneratedRegionMetadata['peakMarkers'] = []
  const elevSpan = Math.max(200, maxElev - minElev)
  for (let i = 0; i < 60 && peakMarkers.length < 7; i++) {
    const x = rng.range(70, WORLD_WIDTH - 70)
    const y = rng.range(60, WORLD_HEIGHT - 130)
    if (model.waterKind(x, y)) continue
    const elev = model.elevation(x, y)
    if (elev < minElev + elevSpan * 0.52) continue
    if (peakMarkers.some((p) => Math.hypot(p.x - x, p.y - y) < 115)) continue
    peakMarkers.push({
      x: Math.round(x),
      y: Math.round(y),
      scale: Number((0.76 + ((elev - minElev) / elevSpan) * 0.34).toFixed(2)),
      elevationM: elev,
    })
  }

  // 3. Deterministic flora clusters & urban building exclusion blocks
  const floraClusters: GeneratedRegionMetadata['floraClusters'] = []
  for (let i = 0; i < 160; i++) {
    const x = ((i * 197 + (seed % 89) + 37) % (WORLD_WIDTH - 44)) + 22
    const y = ((i * 131 + (seed % 53) + 28) % (WORLD_HEIGHT - 60)) + 24
    const elev = model.elevation(x, y)
    const cover = model.landCover(x, y, elev)
    if (cover === 'dense_forest') {
      floraClusters.push({ x, y, kind: 'pine', scale: 0.72 + (i % 4) * 0.14 })
    } else if (cover === 'chaparral' && i % 2 === 0) {
      floraClusters.push({ x, y, kind: 'chaparral', scale: 0.7 + (i % 3) * 0.14 })
    }
  }

  const buildingBlocks: GeneratedRegionMetadata['buildingBlocks'] = []
  for (const anchor of model.stationAnchors) {
    const bx = clamp(anchor.x + 42, 80, WORLD_WIDTH - 110)
    const by = clamp(anchor.y + 18, 80, WORLD_HEIGHT - 110)
    if (!model.waterKind(bx + 25, by + 18)) {
      buildingBlocks.push({ x1: bx, y1: by, x2: bx + 58, y2: by + 36 })
    }
  }

  const region: GeneratedRegionMetadata = {
    name,
    stateCode,
    landform,
    landformLabel: LANDFORM_LABELS[landform],
    centerLat: Number(centerLat.toFixed(4)),
    centerLon: Number(centerLon.toFixed(4)),
    minLat,
    maxLat,
    minLon,
    maxLon,
    seed,
    algorithmSummary: `Seed #${seed} · ${LANDFORM_LABELS[landform]} · ${minElev}–${maxElev} m relief`,
    elevationRangeM: [minElev, maxElev],
    climateNote: model.climateNote,
    theme: REGION_THEMES[landform],
    waterPolygons: model.waterPolygons,
    riverPaths: model.riverPaths,
    peakMarkers,
    floraClusters,
    buildingBlocks,
    regionLabels: model.regionLabels,
    waterLabel: model.waterLabel,
    elevationField,
    landCoverField,
    fieldCols: FIELD_COLS,
    fieldRows: FIELD_ROWS,
  }

  // 4. Fixed GNSS-IR Monitoring Stations (snap out of water if needed)
  const stations: FixedStation[] = model.stationAnchors.map((a, idx) => {
    let sx = a.x
    let sy = a.y
    if (model.waterKind(sx, sy)) {
      sy = clamp(sy - 55, 65, WORLD_HEIGHT - 120)
    }
    const geo = regionWorldToGeo(region, sx, sy)
    const id = idx === 0 ? 'st_primary' : idx === 1 ? 'st_synez' : 'st_east'
    return {
      id,
      code: a.code,
      name: a.name,
      x: Math.round(sx),
      y: Math.round(sy),
      lat: geo.lat,
      lon: geo.lon,
      elevationM: model.elevation(sx, sy),
      radiusUnits: 120,
      online: true,
      outageAtSimMin: stationOutages?.[id],
      statusLabel: 'Online · Fixed GNSS-IR',
    }
  })

  // 5. Procedural Road Nodes (1 Depot + 14 Valid Parking Lots/Trailheads + 2 Closed Road Spurs)
  const nodes: RoadNode[] = []
  // Place depot near primary station on accessible terrain
  let depotX = clamp(stations[0].x + 36, 120, WORLD_WIDTH - 120)
  let depotY = clamp(stations[0].y + 12, 95, WORLD_HEIGHT - 115)
  if (model.waterKind(depotX, depotY)) {
    depotX = 500
    depotY = 390
    if (model.waterKind(depotX, depotY)) depotY = 470
  }
  const makeNode = (
    id: string,
    nodeName: string,
    subtitle: string,
    kind: RoadNode['kind'],
    x: number,
    y: number,
    roughAccess: boolean,
    closed = false,
    closedReason?: string,
  ): RoadNode => {
    const geo = regionWorldToGeo(region, x, y)
    const elev = model.elevation(x, y)
    const cover = model.landCover(x, y, elev)
    const canopyDensity =
      cover === 'dense_forest'
        ? Number(rng.range(0.56, 0.76).toFixed(2))
        : cover === 'chaparral'
          ? Number(rng.range(0.32, 0.54).toFixed(2))
          : Number(rng.range(0.16, 0.34).toFixed(2))
    const slopePenalty = landform === 'rocky_front_range' ? 0.14 : landform === 'river_gorge_cascades' ? 0.08 : 0.04
    const horizonClearance = Number(
      clamp(0.94 - canopyDensity * 0.25 - (roughAccess ? slopePenalty : 0), 0.56, 0.96).toFixed(2),
    )
    const cell = worldToCell(x, y)
    return {
      id,
      name: nodeName,
      subtitle,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      lat: geo.lat,
      lon: geo.lon,
      elevationM: elev,
      canopyDensity,
      horizonClearance,
      roughAccess,
      closed,
      closedReason,
      cellCol: cell.col,
      cellRow: cell.row,
    }
  }

  nodes.push(
    makeNode('depot_hub', `${stateCode} Fleet Hub`, 'Volunteer staging depot', 'depot', depotX, depotY, false),
  )

  // Stratified 5x3 spatial grid sampling ensures balanced, playable parking lots across the entire map
  const sectors: Array<{ xMin: number; xMax: number; yMin: number; yMax: number }> = []
  for (let sr = 0; sr < 3; sr++) {
    for (let sc = 0; sc < 5; sc++) {
      sectors.push({
        xMin: 68 + sc * 180,
        xMax: 68 + (sc + 1) * 180 - 24,
        yMin: 72 + sr * 162,
        yMax: 72 + (sr + 1) * 162 - 22,
      })
    }
  }

  let nameIdx = 0
  for (let si = 0; si < sectors.length && nodes.length < 16; si++) {
    const sec = sectors[si]
    let placed = false
    for (let attempt = 0; attempt < 24 && !placed; attempt++) {
      const cx = rng.range(sec.xMin, sec.xMax)
      const cy = rng.range(sec.yMin, sec.yMax)
      if (model.waterKind(cx, cy)) continue
      if (nodes.some((n) => Math.hypot(n.x - cx, n.y - cy) < 92)) continue
      const elev = model.elevation(cx, cy)
      const cover = model.landCover(cx, cy, elev)
      const highRatio = (elev - minElev) / elevSpan
      const rough = highRatio > 0.62 || cover === 'ridge_rock'
      const kind: RoadNode['kind'] = rough
        ? 'trailhead'
        : cover === 'coastal_urban'
          ? 'residential'
          : highRatio > 0.4
            ? 'highway_overlook'
            : 'parking_lot'
      const nodeLabel = model.nodeNamePool[nameIdx % model.nodeNamePool.length]
      nameIdx += 1
      nodes.push(
        makeNode(
          `node_${si}_${nameIdx}`,
          nodeLabel,
          rough ? '4×4 ridge trailhead' : `${cover.replace('_', ' ')} turnout`,
          kind,
          cx,
          cy,
          rough,
        ),
      )
      placed = true
    }
  }

  // Add 1 closed-road spur node (for invalid placement feedback) without breaking graph connectivity
  for (let attempt = 0; attempt < 30; attempt++) {
    const cx = rng.range(240, WORLD_WIDTH - 220)
    const cy = rng.range(110, WORLD_HEIGHT - 160)
    if (model.waterKind(cx, cy)) continue
    if (nodes.some((n) => Math.hypot(n.x - cx, n.y - cy) < 72)) continue
    nodes.push(
      makeNode(
        'closed_road_1',
        model.nodeNamePool[model.nodeNamePool.length - 1] || 'Closed Fire Road',
        'Seasonal hazard closure',
        'closed_road',
        cx,
        cy,
        true,
        true,
        'Road closed due to hazard/emergency gate — volunteer parking prohibited.',
      ),
    )
    break
  }

  // 6. Connect open nodes via Prim's MST + short scenic loop edges (100% reachable road network)
  const openNodes = nodes.filter((n) => !n.closed)
  const edges: RoadEdge[] = []
  const edgeKeys = new Set<string>()
  const addEdge = (a: RoadNode, b: RoadNode) => {
    const key = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`
    if (edgeKeys.has(key) || a.id === b.id) return
    edgeKeys.add(key)
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    const roadClass: RoadEdge['roadClass'] =
      a.roughAccess || b.roughAccess || a.closed || b.closed
        ? 'trail_road'
        : dist > 200
          ? 'highway'
          : (a.elevationM + b.elevationM) / 2 > minElev + elevSpan * 0.45
            ? 'canyon'
            : 'arterial'
    edges.push({ from: a.id, to: b.id, roadClass, distanceUnits: dist })
  }

  // Build paved-only backbone first so non-4x4 cars can always reach every paved node!
  const pavedNodes = openNodes.filter((n) => !n.roughAccess)
  const roughNodes = openNodes.filter((n) => n.roughAccess)

  const segmentCost = (a: RoadNode, b: RoadNode) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    // Penalize water crossings so roads wrap naturally around lakes and coastlines (bridges only when required)
    let waterHits = 0
    for (const t of [0.25, 0.5, 0.75]) {
      if (model.waterKind(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) waterHits += 1
    }
    return d + waterHits * 420
  }

  const connectMst = (pool: RoadNode[]) => {
    if (pool.length < 2) return
    const visited = new Set<string>([pool[0].id])
    while (visited.size < pool.length) {
      let bestA: RoadNode | null = null
      let bestB: RoadNode | null = null
      let bestD = Infinity
      for (const a of pool) {
        if (!visited.has(a.id)) continue
        for (const b of pool) {
          if (visited.has(b.id)) continue
          const d = segmentCost(a, b)
          if (d < bestD) {
            bestD = d
            bestA = a
            bestB = b
          }
        }
      }
      if (!bestA || !bestB) break
      visited.add(bestB.id)
      addEdge(bestA, bestB)
    }
  }

  connectMst(pavedNodes)
  // Add scenic paved loops so vehicles have realistic shortest-path choices without cutting through lakes
  for (const a of pavedNodes) {
    const nearest = [...pavedNodes]
      .filter((b) => b.id !== a.id)
      .sort((u, v) => segmentCost(a, u) - segmentCost(a, v))
      .slice(0, 2)
    for (const b of nearest) {
      if (segmentCost(a, b) < 260) addEdge(a, b)
    }
  }
  // Attach rough 4x4 trailheads to nearest open nodes
  for (const rNode of roughNodes) {
    const nearest = [...openNodes]
      .filter((b) => b.id !== rNode.id)
      .sort((u, v) => segmentCost(rNode, u) - segmentCost(rNode, v))
      .slice(0, 2)
    for (const b of nearest) addEdge(rNode, b)
  }
  // Connect closed spur visually to nearest node
  for (const cNode of nodes.filter((n) => n.closed)) {
    const nearest = [...openNodes].sort(
      (u, v) => Math.hypot(u.x - cNode.x, u.y - cNode.y) - Math.hypot(v.x - cNode.x, v.y - cNode.y),
    )[0]
    if (nearest) addEdge(cNode, nearest)
  }

  // 7. Historical Wildfire Context Polygons (purely contextual)
  const fireZones: WildfireContextZone[] = [0, 1, 2].map((idx) => {
    const cx = idx === 0 ? 195 + rng.range(-30, 30) : idx === 1 ? 560 + rng.range(-40, 40) : 810 + rng.range(-35, 25)
    const cy = idx === 0 ? 255 + rng.range(-40, 40) : idx === 1 ? 235 + rng.range(-45, 45) : 175 + rng.range(-30, 45)
    const pts: Vec2[] = []
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      const r = 68 + rng.range(-16, 26)
      pts.push({ x: Math.round(cx + Math.cos(a) * r), y: Math.round(cy + Math.sin(a) * r * 0.72) })
    }
    return {
      id: `wf_${seed}_${idx}`,
      name: `${stateCode} Historical Context Perimeter #${idx + 1}`,
      year: 2017 + ((seed + idx * 2) % 7),
      acres: 9500 + ((seed * (idx + 3)) % 24000),
      points: pts,
      note: 'Simulated historical fire corridor context only — never an ignition prediction.',
    }
  })

  // 8. Pick 3 deterministic dry-stress anomaly pockets near blind-spot parking nodes (away from fixed stations)
  const blindSpotNodes = openNodes
    .filter((n) => n.kind !== 'depot')
    .sort((a, b) => {
      const dA = Math.min(...stations.map((s) => Math.hypot(a.x - s.x, a.y - s.y)))
      const dB = Math.min(...stations.map((s) => Math.hypot(b.x - s.x, b.y - s.y)))
      return dB - dA
    })

  const pockets: Array<{ x: number; y: number; rx: number; ry: number; depth: number }> = []
  for (const n of blindSpotNodes) {
    if (pockets.length >= 3) break
    if (pockets.some((p) => Math.hypot(p.x - n.x, p.y - n.y) < 175)) continue
    pockets.push({
      x: n.x + rng.range(-10, 10),
      y: n.y + rng.range(-10, 10),
      rx: vegetationPattern === 'ridge_stress' ? 108 : 98,
      ry: 78,
      depth: 36 + rng.range(-2, 4),
    })
  }

  // 9. Build 24x15 EnvironmentCell[] grid
  const cells: EnvironmentCell[] = []
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const index = row * GRID_COLS + col
      const center = cellCenter(col, row)
      const geo = regionWorldToGeo(region, center.x, center.y)
      const elevationM = model.elevation(center.x, center.y)
      const landCover = model.landCover(center.x, center.y, elevationM)
      const monitorable = landCover !== 'ocean' && landCover !== 'water_reservoir'

      const nx = (center.x / WORLD_WIDTH) * 3.8
      const ny = (center.y / WORLD_HEIGHT) * 2.6
      const macroNoise = fbm2d(nx, ny, seed + 23, 3)

      let moisture = model.baseMoistureBias(center.x, center.y, landCover) + (macroNoise - 0.5) * 20
      for (const p of pockets) {
        const dx = (center.x - p.x) / p.rx
        const dy = (center.y - p.y) / p.ry
        const d2 = dx * dx + dy * dy
        if (d2 < 3.5) {
          moisture -= p.depth * Math.exp(-d2 * 1.05)
        }
      }

      const trueMoisturePct = monitorable ? Number(clamp(moisture, 48, 126).toFixed(1)) : 100
      const trueAnomalyScore = monitorable
        ? Number(clamp((84 - trueMoisturePct) / 24, 0, 1).toFixed(3))
        : 0

      const canopyPen = landCover === 'dense_forest' ? 0.22 : landCover === 'chaparral' ? 0.11 : 0.05
      const gorgePen = landform === 'rocky_front_range' && elevationM > 2100 ? 0.12 : 0
      const baseSatVis = clamp((0.91 - canopyPen - gorgePen) * satScale, 0.3, 0.98)

      let fireWeight = 0
      for (const z of fireZones) {
        if (pointInPolygon(center, z.points)) fireWeight = Math.max(fireWeight, 0.78)
      }

      cells.push({
        col,
        row,
        index,
        x: center.x,
        y: center.y,
        lat: geo.lat,
        lon: geo.lon,
        areaKm2: CELL_AREA_KM2,
        landCover,
        monitorable,
        elevationM,
        initialTrueMoisturePct: trueMoisturePct,
        dryingRatePctPerMin: computeCellDryingRatePctPerMin(
          landCover,
          landform,
          center.x,
          center.y,
          monitorable,
        ),
        trueMoisturePct,
        trueAnomalyScore,
        trueSignalShiftDb: syntheticMoistureToSignalShiftDb(trueMoisturePct),
        estimatedMoisturePct: null,
        uncertainty: 1.0,
        freshness: 0,
        observed: false,
        observedByStation: false,
        observedByVehicle: false,
        vehicleContribution: 0,
        validEpochCount: 0,
        lastObservedSimMin: null,
        satelliteVisibility: Number(baseSatVis.toFixed(2)),
        priorityScore: 0,
        fireContextWeight: fireWeight,
        inspected: false,
        inspectionConfirmedAnomaly: null,
      })
    }
  }

  return { region, cells, nodes, edges, stations, fireZones }
}
