// Pure spatial projection and clustering for LIVE WILDFIRE CONTEXT
// (NASA FIRMS VIIRS NOAA-20 24h & CAL FIRE incidents).
// Strictly contextual — never alters synthetic ground-truth moisture
// or implies wildfire ignition/spread predictions.

import type { FireRecord } from '../../types.ts'
import type {
  GeneratedRegionMetadata,
  LiveHotspotCluster,
  LiveHotspotProjection,
} from '../models/types.ts'
import { WORLD_HEIGHT, WORLD_WIDTH } from '../scenarios/santaBarbaraMap.ts'
import { classifyUsCoordinate } from './RegionGenerator.ts'
import { compassBearing, geoToRegionWorld, haversineKm } from './TerrainContours.ts'

export interface RegionalLiveFireSummary {
  inRegionHotspots: LiveHotspotProjection[]
  inRegionFirmsCount: number
  inRegionCalfireCount: number
  nearby100KmCount: number
  nearestHotspot: {
    distanceKm: number
    bearing: string
    lat: number
    lon: number
    frp?: number
    time: string
    source: 'firms' | 'calfire'
  } | null
  fetchedAt: string | null
  isLive: boolean
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

/**
 * Projects live NASA FIRMS VIIRS 24h hotspots & CAL FIRE incidents into the active
 * region's local SVG world coordinates (0..1000 x 0..640) and calculates nearest-hotspot
 * situational context when the local 36×22 km viewport has no active thermal detections.
 */
export function projectLiveHotspotsToRegion(
  region: GeneratedRegionMetadata,
  firmsRecords: FireRecord[],
  calfireRecords: FireRecord[],
  fetchedAt: string | null,
  isLive: boolean,
): RegionalLiveFireSummary {
  const inRegionCalfire: LiveHotspotProjection[] = []
  const inRegionFirms: LiveHotspotProjection[] = []
  let inRegionFirmsCount = 0
  let inRegionCalfireCount = 0
  let nearby100KmCount = 0
  let nearestHotspot: RegionalLiveFireSummary['nearestHotspot'] = null

  const padLat = 0.015
  const padLon = 0.025

  const processRecord = (rec: FireRecord, source: 'firms' | 'calfire') => {
    if (!Number.isFinite(rec.lat) || !Number.isFinite(rec.lon)) return
    // Exclude already-contained / finalized seasonal CAL FIRE records from active 24h context counts
    if (source === 'calfire' && rec.metadata?.final === true) return

    const distKm = haversineKm(region.centerLat, region.centerLon, rec.lat, rec.lon)
    const frp = toFiniteNumber(rec.metadata?.frp)
    const brightTi4 = toFiniteNumber(rec.metadata?.bright_ti4)
    const confidence =
      rec.metadata?.confidence !== undefined ? String(rec.metadata.confidence) : undefined
    const daynight =
      rec.metadata?.daynight !== undefined ? String(rec.metadata.daynight) : undefined
    const label =
      typeof rec.metadata?.name === 'string'
        ? rec.metadata.name
        : typeof rec.metadata?.incident === 'string'
          ? rec.metadata.incident
          : undefined

    if (distKm <= 100) {
      nearby100KmCount += 1
    }

    if (!nearestHotspot || distKm < nearestHotspot.distanceKm) {
      nearestHotspot = {
        distanceKm: Number(distKm.toFixed(1)),
        bearing: compassBearing(region.centerLat, region.centerLon, rec.lat, rec.lon),
        lat: rec.lat,
        lon: rec.lon,
        frp,
        time: rec.time,
        source,
      }
    }

    const inBounds =
      rec.lat >= region.minLat - padLat &&
      rec.lat <= region.maxLat + padLat &&
      rec.lon >= region.minLon - padLon &&
      rec.lon <= region.maxLon + padLon

    if (inBounds) {
      const pt = geoToRegionWorld(region, rec.lat, rec.lon)
      const clampedX = Math.max(14, Math.min(WORLD_WIDTH - 14, pt.x))
      const clampedY = Math.max(14, Math.min(WORLD_HEIGHT - 14, pt.y))
      const proj: LiveHotspotProjection = {
        id: rec.id,
        source,
        lat: rec.lat,
        lon: rec.lon,
        x: Number(clampedX.toFixed(1)),
        y: Number(clampedY.toFixed(1)),
        time: rec.time,
        frp,
        brightTi4,
        confidence,
        daynight,
        label,
      }
      if (source === 'firms') {
        inRegionFirmsCount += 1
        inRegionFirms.push(proj)
      } else {
        inRegionCalfireCount += 1
        inRegionCalfire.push(proj)
      }
    }
  }

  for (const r of firmsRecords) processRecord(r, 'firms')
  for (const r of calfireRecords) processRecord(r, 'calfire')

  // Always retain active CAL FIRE incidents first, then highest-FRP VIIRS detections up to 80 SVG markers
  inRegionFirms.sort((a, b) => (b.frp ?? -1) - (a.frp ?? -1))
  const inRegionHotspots: LiveHotspotProjection[] = [
    ...inRegionCalfire.slice(0, 20),
    ...inRegionFirms.slice(0, Math.max(0, 80 - Math.min(20, inRegionCalfire.length))),
  ]

  return {
    inRegionHotspots,
    inRegionFirmsCount,
    inRegionCalfireCount,
    nearby100KmCount,
    nearestHotspot,
    fetchedAt,
    isLive,
  }
}

/**
 * Groups continental U.S. live NASA FIRMS hotspots into top spatial activity clusters
 * so players can jump straight to a real thermal-context corridor in UsRegionSelectorModal.
 */
export function clusterLiveFirmsHotspots(
  firmsRecords: FireRecord[],
  maxClusters = 6,
): LiveHotspotCluster[] {
  if (!firmsRecords.length) return []

  const buckets = new Map<
    string,
    { sumLat: number; sumLon: number; count: number; maxFrp: number; latestTime: string }
  >()

  // Contiguous U.S. bounds filter so border-edge outliers don't land off the schematic US silhouette
  for (const r of firmsRecords) {
    if (
      !Number.isFinite(r.lat) ||
      !Number.isFinite(r.lon) ||
      r.lat < 25.5 ||
      r.lat > 48.8 ||
      r.lon < -124.5 ||
      r.lon > -67.5
    ) {
      continue
    }
    const gLat = Math.round(r.lat / 0.75)
    const gLon = Math.round(r.lon / 0.75)
    const key = `${gLat}_${gLon}`
    const frp = toFiniteNumber(r.metadata?.frp) ?? 0
    const existing = buckets.get(key)
    if (!existing) {
      buckets.set(key, {
        sumLat: r.lat,
        sumLon: r.lon,
        count: 1,
        maxFrp: frp,
        latestTime: r.time || '',
      })
    } else {
      existing.sumLat += r.lat
      existing.sumLon += r.lon
      existing.count += 1
      if (frp > existing.maxFrp) existing.maxFrp = frp
      if ((r.time || '') > existing.latestTime) existing.latestTime = r.time || existing.latestTime
    }
  }

  const ranked = Array.from(buckets.entries())
    .map(([key, b]) => {
      const lat = Number((b.sumLat / b.count).toFixed(3))
      const lon = Number((b.sumLon / b.count).toFixed(3))
      const info = classifyUsCoordinate(lat, lon)
      const score = b.count * 2.4 + Math.min(80, b.maxFrp * 0.35)
      return {
        id: `cluster_${key}`,
        lat,
        lon,
        count: b.count,
        maxFrp: Number(b.maxFrp.toFixed(1)),
        latestTime: b.latestTime,
        regionLabel: info.name,
        stateCode: info.stateCode,
        score,
      }
    })
    .sort((a, b) => b.score - a.score)

  // Spatially diversify top picks so clusters aren't right next to each other (~160 km min spacing)
  const picked: LiveHotspotCluster[] = []
  for (const cand of ranked) {
    if (picked.length >= maxClusters) break
    if (picked.some((p) => haversineKm(p.lat, p.lon, cand.lat, cand.lon) < 160)) continue
    picked.push({
      id: cand.id,
      lat: cand.lat,
      lon: cand.lon,
      count: cand.count,
      maxFrp: cand.maxFrp,
      latestTime: cand.latestTime,
      regionLabel: cand.regionLabel,
      stateCode: cand.stateCode,
    })
  }

  return picked
}
