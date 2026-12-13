import type {
  BenchmarkDemoParams,
  BenchmarkDemoResponse,
  CorrelationResponse,
  FireRecord,
  HealthResponse,
  SimulationParams,
  SimulationResponse,
  SitesResponse,
  SourceCatalogItem,
  SystemStatusMap,
  TimeSeriesResponse,
  VehicleCapabilityRecord,
  VehicleSessionRecord,
} from './types'

const API_BASE = '/api/v1'
const TOKEN_STORAGE_KEY = 'wildfire_gnss_session_token'

export function getSessionToken(): string {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY) || ''
}

export function setSessionToken(token: string): void {
  const cleaned = token.trim()
  if (cleaned) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, cleaned)
  } else {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (import.meta.env.MODE === 'judges') {
    const { publicRequest } = await import('./publicRequest')
    return publicRequest(path, init) as Promise<T>
  }
  const headers = new Headers(init?.headers)
  const token = getSessionToken()
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const err = await res.json()
      if (typeof err?.detail === 'string') detail = err.detail
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

export function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/health')
}

export function fetchSources(): Promise<SourceCatalogItem[]> {
  return request<SourceCatalogItem[]>('/sources')
}

export function fetchSystemStatus(): Promise<SystemStatusMap> {
  return request<SystemStatusMap>('/sources/status')
}

export function fetchSites(prefix?: string, limit = 1500): Promise<SitesResponse> {
  const qs = new URLSearchParams({ limit: String(limit) })
  if (prefix) qs.set('prefix', prefix)
  return request<SitesResponse>(`/sites?${qs.toString()}`)
}

export function fetchDevices(): Promise<Record<string, unknown>[]> {
  return request<Record<string, unknown>[]>('/devices')
}

export function fetchVehicleCapabilities(): Promise<VehicleCapabilityRecord[]> {
  return request<VehicleCapabilityRecord[]>('/vehicles/capabilities')
}

export function fetchVehicleSessions(limit = 50): Promise<VehicleSessionRecord[]> {
  return request<VehicleSessionRecord[]>(`/vehicles/sessions?limit=${limit}`)
}

export function fetchFires(
  source?: string,
  limit = 600,
): Promise<TimeSeriesResponse<FireRecord>> {
  const qs = new URLSearchParams({ limit: String(limit) })
  if (source) qs.set('source', source)
  return request<TimeSeriesResponse<FireRecord>>(`/fires?${qs.toString()}`)
}

export function fetchTransmissometry(
  limit = 100,
): Promise<TimeSeriesResponse<Record<string, unknown>>> {
  return request<TimeSeriesResponse<Record<string, unknown>>>(
    `/analysis/transmissometry?limit=${limit}`,
  )
}

export function fetchGnssIr(
  limit = 100,
): Promise<TimeSeriesResponse<Record<string, unknown>>> {
  return request<TimeSeriesResponse<Record<string, unknown>>>(
    `/analysis/gnss-ir?limit=${limit}`,
  )
}

export function fetchNmriLfmcCorrelation(params: {
  site_id: string
  species: string
  max_distance_m: number
  max_hours: number
  allow_unknown: boolean
}): Promise<CorrelationResponse> {
  const qs = new URLSearchParams({
    site_id: params.site_id,
    species: params.species,
    max_distance_m: String(params.max_distance_m),
    max_hours: String(params.max_hours),
    allow_unknown: String(params.allow_unknown),
  })
  return request<CorrelationResponse>(`/analysis/nmri-lfmc?${qs.toString()}`)
}

export function runCrowdsourcingSimulation(
  params: SimulationParams,
): Promise<SimulationResponse> {
  return request<SimulationResponse>('/analysis/simulate', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}

export function runCrowdsourcingBenchmarkDemo(
  params: BenchmarkDemoParams,
): Promise<BenchmarkDemoResponse> {
  return request<BenchmarkDemoResponse>('/analysis/crowdsourcing/demo', {
    method: 'POST',
    body: JSON.stringify(params),
  })
}
