// Live keyless NASA FIRMS (VIIRS NOAA-20 24h) & CAL FIRE context loader.
// Fetches the auto-refreshed `public-context` GitHub branch (CORS enabled, zero API keys),
// with automatic graceful fallback when offline.

import type { FireRecord } from './types'

export const LIVE_CONTEXT_URL =
  'https://raw.githubusercontent.com/student2wwwwww-wq/Wildfire-GNSS-Fuel-Moisture/public-context/context.json'

interface RawContextRow {
  lat: number
  lon: number
  time: string
  updated?: string
  metadata?: Record<string, unknown>
}

interface RawContextFeed {
  fetched?: string
  failed?: boolean
  records?: RawContextRow[]
}

interface RawContextPayload {
  firms?: RawContextFeed
  firms_us?: RawContextFeed
  calfire?: RawContextFeed
}

export interface LiveFireContext {
  fetchedAt: string | null
  firmsCa: FireRecord[]
  firmsUs: FireRecord[]
  calfire: FireRecord[]
  isLive: boolean
}

let cachedPromise: Promise<LiveFireContext | null> | null = null

function normalizeRows(source: string, rows: RawContextRow[] | undefined): FireRecord[] {
  if (!Array.isArray(rows)) return []
  return rows.map((r, idx) => ({
    id: `${source}_live_${idx + 1}`,
    source,
    site_id: `${source}:${r.lat.toFixed(3)}_${r.lon.toFixed(3)}`,
    lat: r.lat,
    lon: r.lon,
    time: r.time,
    updated: r.updated ?? r.time,
    event_id: `${source}_${idx + 1}`,
    mode: 'context',
    quality: true,
    metadata: r.metadata ?? {},
  }))
}

async function loadFromNetwork(forceRefresh: boolean): Promise<LiveFireContext | null> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 8000)
  try {
    const url = forceRefresh ? `${LIVE_CONTEXT_URL}?t=${Date.now()}` : LIVE_CONTEXT_URL
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!res.ok) return null
    const raw = (await res.json()) as RawContextPayload
    const firmsCa = normalizeRows('firms', raw.firms?.records)
    const firmsUs = normalizeRows('firms_us', raw.firms_us?.records ?? raw.firms?.records)
    const calfire = normalizeRows('calfire', raw.calfire?.records)
    const fetchedAt = raw.firms_us?.fetched ?? raw.firms?.fetched ?? raw.calfire?.fetched ?? null
    if (firmsCa.length === 0 && firmsUs.length === 0 && calfire.length === 0) return null
    return {
      fetchedAt,
      firmsCa,
      firmsUs,
      calfire,
      isLive: true,
    }
  } catch {
    return null
  } finally {
    window.clearTimeout(timeout)
  }
}

export function fetchLiveFireContext(forceRefresh = false): Promise<LiveFireContext | null> {
  if (forceRefresh || !cachedPromise) {
    const promise = loadFromNetwork(forceRefresh).then((res) => {
      // Never lock in a failed/offline null result so coming back online recovers cleanly
      if (!res && cachedPromise === promise) {
        cachedPromise = null
      }
      return res
    })
    cachedPromise = promise
  }
  return cachedPromise
}
