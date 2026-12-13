export interface HealthResponse {
  status: string
  version: string
}

export interface SourceCatalogItem {
  id: string
  mode: string
  attribution: string
}

export interface SourceStatusEntry {
  status: string
  ingested: string | null
  last_success?: string | null
  receipt_stale?: boolean
  latest_timestamp?: string | null
  latest_live_timestamp?: string | null
  live_stale?: boolean
  last_result?: Record<string, unknown>
}

export type SystemStatusMap = Record<string, SourceStatusEntry>

export interface SiteRecord {
  id: string
  lat: number
  lon: number
  context: Record<string, unknown>
}

export interface SitesResponse {
  crs?: string
  count: number
  sites: SiteRecord[]
}

export interface TimeSeriesResponse<T = Record<string, unknown>> {
  crs?: string
  latest_timestamp: string | null
  count: number
  valid_count: number
  records: T[]
}

export interface FireRecord {
  id: string
  source: string
  site_id: string
  time: string
  updated: string
  event_id: string
  mode: string
  quality: boolean
  lat: number
  lon: number
  metadata: Record<string, unknown>
}

export interface VehicleCapabilityRecord {
  id: string
  device_id: string
  capability: 'RAW_OBSERVABLES' | 'PVT_ONLY' | 'UNSUPPORTED'
  opt_in: boolean
  report: {
    interface: string | null
    fields: string[]
    antenna: string | null
    evidence: string
    missing_requirements?: string[]
  }
}

export interface VehicleSessionRecord {
  id: string
  device_id: string
  session_id: string
  start: string
  end: string
  moving: boolean
  summary: {
    duration_s: number
    window_minutes: number | null
    antenna_location?: string | null
    visible_satellites: number
    valid_rate: number
    mean_cn0_dbhz: number | null
    mean_uncertainty_m: number | null
    mode: string
  }
}

export interface CorrelationStats {
  status: 'OK' | 'INSUFFICIENT_MATCHED_OBSERVATIONS'
  matched_count: number
  pearson?: number
  pearson_p?: number
  pearson_ci95?: [number, number]
  spearman?: number
  spearman_p?: number
  slope?: number
  intercept?: number
  r_squared?: number
  mae?: number
  rmse?: number
}

export interface MatchedPair {
  indicator_date: string
  sample_date: string
  indicator: number
  lfmc: number
  max_distance_m: number
  max_residual_hours: number
  latest_sample: string
}

export interface CorrelationResponse {
  status: 'OK' | 'INSUFFICIENT_MATCHED_OBSERVATIONS'
  indicator: string
  site_id: string
  species: string
  mode: string | null
  matched_count: number
  latest_timestamp: string | null
  latest_indicator: string | null
  latest_matched_sample: string | null
  policy: Record<string, unknown>
  matches: MatchedPair[]
  stats: CorrelationStats
  seasonal: Record<string, CorrelationStats>
  anomalies: CorrelationStats
  lags: Record<string, CorrelationStats>
}

export interface SimulationParams {
  devices: number
  visits_per_day: number
  days: number
  distribution: 'uniform' | 'clustered'
  minutes: 5 | 10 | 20
  stations: number
  repeat_probability: number
  seed: number
}

export interface SimulatedVisit {
  mode: 'SIMULATED'
  device: number
  date: string
  start_minute: number
  minutes: number
  station: number
  grid_x: number
  grid_y: number
  repeat: boolean
}

export interface SimulationResponse {
  mode: 'SIMULATED'
  config: SimulationParams & { start_date: string }
  station_coverage: number
  repeat_visit_rate: number
  observations: SimulatedVisit[]
}

export interface BenchmarkDemoParams {
  days: number
  midday_start_utc: number
  midday_end_utc: number
  b0_db: number
  frame_bias_db: number
  noise_db: number
  dropout_rate: number
  seed: number
}

export interface ErrorMetrics {
  count: number
  mae: number
  rmse: number
}

export interface WindowPredictionPoint {
  start: string
  truth_db: number
  mlp_db: number
  geometry_db: number
  fixed_sector_db: number | null
  valid_count: number
  coverage: number
}

export interface WindowEvaluation {
  status: 'OK' | 'INSUFFICIENT_MATCHED_OBSERVATIONS'
  target: string
  eligible_dates: string[]
  training_dates?: string[]
  testing_dates?: string[]
  window_count: number
  valid_rate: number
  effective_rate: number
  fixed_sector_rate?: number
  mlp?: ErrorMetrics
  geometry?: ErrorMetrics
  common_windows?: {
    mlp: ErrorMetrics
    geometry: ErrorMetrics
    fixed_sector: ErrorMetrics
  }
  test_series?: WindowPredictionPoint[]
}

export interface SyntheticEpochSample {
  time: string
  satellite: string
  azimuth: number
  elevation: number
  reference_cn0_dbhz: number
  test_cn0_dbhz: number
  raw_db: number
  b0_db: number
  frame_db: number
  corrected_db: number | null
  valid: boolean
}

export interface BenchmarkDemoResponse {
  mode: 'SIMULATED_BENCHMARK'
  synthetic: true
  notice: string
  target: string
  config: BenchmarkDemoParams
  sample_epochs: SyntheticEpochSample[]
  evaluations: Record<'5' | '10' | '20', WindowEvaluation>
}
