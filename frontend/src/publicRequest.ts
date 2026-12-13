// The public bundle reads exported research archives, fetches live NASA FIRMS / CAL FIRE
// updates from the keyless `public-context` feed (with offline fallback), and runs synthetic
// experiments locally via Pyodide.
import type { CorrelationResponse, FireRecord, SitesResponse } from './types'
import { fetchLiveFireContext } from './liveContext'

async function snapshot<T>(name: string): Promise<T> {
  const response = await fetch('./snapshot/' + name + '.json')
  if (!response.ok) throw Error('Snapshot unavailable: ' + name)
  return response.json()
}

type StatusEntry = { status?: string; latest_timestamp?: string | null; ingested?: string | null }
type Network = {
  sources: unknown[]
  sites: Record<string, SitesResponse>
  fires: Record<string, { count: number; records: FireRecord[] }>
  status: Record<string, StatusEntry>
}

const network = snapshot<Network>('network')
let worker: Worker | undefined
let sequence = 0
type Params = Record<string, number | string>

async function experiment(params: Params, sim: boolean) {
  const defaults = await snapshot<Array<{ config: Params }>>('defaults')
  const cached = defaults.find(
    (row, i) =>
      (i > 0) === sim && Object.entries(params).every(([key, val]) => row.config[key] === val),
  )
  if (cached) return cached
  const id = ++sequence
  const task = (worker ??= new Worker(new URL('./science.worker.js', import.meta.url)))
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      task.removeEventListener('message', receive)
      task.removeEventListener('error', failed)
    }
    const failed = () => {
      finish()
      worker = undefined
      reject(Error('Could not load the Python runtime. Retry with a network connection.'))
    }
    const receive = (e: MessageEvent) => {
      if (e.data.id !== id) return
      finish()
      if (e.data.error) reject(Error(e.data.error))
      else resolve(e.data.value)
    }
    const timer = setTimeout(failed, 120000)
    task.addEventListener('message', receive)
    task.addEventListener('error', failed)
    task.postMessage({ id, params, sim, url: new URL('./crowd.py', document.baseURI).href })
  })
}

export async function publicRequest(path: string, init?: RequestInit): Promise<unknown> {
  const [route, query] = path.split('?')
  const q = new URLSearchParams(query)
  const data = await network
  switch (route) {
    case '/sites':
      return data.sites[q.get('prefix')!]
    case '/sources':
      return data.sources
    case '/sources/status': {
      const live = await fetchLiveFireContext()
      if (!live) return data.status
      const merged: Record<string, StatusEntry> = { ...data.status }
      if (live.firmsCa.length > 0) {
        merged.firms = {
          ...(merged.firms ?? {}),
          status: 'live',
          ingested: live.fetchedAt ?? live.firmsCa[0].time,
          latest_timestamp: live.firmsCa[0].time,
        }
      }
      if (live.calfire.length > 0) {
        merged.calfire = {
          ...(merged.calfire ?? {}),
          status: 'live',
          ingested: live.fetchedAt ?? live.calfire[0].time,
          latest_timestamp: live.calfire[0].time,
        }
      }
      return merged
    }
    case '/fires': {
      const src = q.get('source') || 'firms'
      const live = await fetchLiveFireContext()
      if (live) {
        if (src === 'firms_us' && live.firmsUs.length > 0) {
          return { count: live.firmsUs.length, records: live.firmsUs }
        }
        if (src === 'firms' && live.firmsCa.length > 0) {
          return { count: live.firmsCa.length, records: live.firmsCa }
        }
        if (src === 'calfire' && live.calfire.length > 0) {
          return { count: live.calfire.length, records: live.calfire }
        }
      }
      return data.fires[src === 'firms_us' ? 'firms' : src] ?? { count: 0, records: [] }
    }
    case '/devices':
    case '/vehicles/sessions':
    case '/vehicles/capabilities':
      return []
    case '/analysis/gnss-ir':
    case '/analysis/transmissometry':
      return { records: [], count: 0 }
    case '/analysis/simulate':
    case '/analysis/crowdsourcing/demo':
      return experiment(JSON.parse(String(init?.body)), route.endsWith('/simulate'))
    case '/analysis/nmri-lfmc': {
      const site_id = q.get('site_id')!
      const species = q.get('species')
      if (!data.sites.pbo_h2o.sites.some((s) => s.id === site_id)) throw Error('Unknown station')
      const empty = { status: 'INSUFFICIENT_MATCHED_OBSERVATIONS', matched_count: 0, site_id, species }
      // This archive lacks footprint and uncertainty metadata required by strict screening.
      if (q.get('allow_unknown') !== 'true') return empty
      const rows = await snapshot<Record<string, CorrelationResponse | string>>(site_id.split(':')[1])
      const row = rows[[q.get('max_distance_m'), species, q.get('max_hours')].join('/')]
      return typeof row === 'string' ? rows[row] : row ?? empty
    }
    default:
      throw Error('Not available in the public edition')
  }
}
