// Pure TypeScript port of app/crowd.py:
// Multi-vehicle lattice coverage simulator and 5/10/20-minute short-window MLP reconstruction benchmark.

export type Duration = 5 | 10 | 20

export interface SimulationInput {
  devices?: number
  visits_per_day?: number
  days?: number
  distribution?: 'uniform' | 'clustered'
  minutes?: Duration
  stations?: number
  repeat_probability?: number
  seed?: number
  start_date?: string
}

export interface SimulationConfig {
  devices: number
  visits_per_day: number
  days: number
  distribution: 'uniform' | 'clustered'
  minutes: Duration
  stations: number
  repeat_probability: number
  seed: number
  start_date: string
}

export interface SimulatedVisit {
  mode: 'SIMULATED'
  device: number
  date: string
  start_minute: number
  minutes: Duration
  station: number
  grid_x: number
  grid_y: number
  repeat: boolean
}

export interface SimulationResult {
  mode: 'SIMULATED'
  config: SimulationConfig
  station_coverage: number
  repeat_visit_rate: number
  observations: SimulatedVisit[]
}

export interface BenchmarkDemoInput {
  days?: number
  midday_start_utc?: number
  midday_end_utc?: number
  b0_db?: number
  frame_bias_db?: number
  noise_db?: number
  dropout_rate?: number
  seed?: number
}

export interface BenchmarkDemoConfig {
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

export interface BenchmarkDemoResult {
  mode: 'SIMULATED_BENCHMARK'
  synthetic: true
  notice: string
  target: string
  config: BenchmarkDemoConfig
  sample_epochs: SyntheticEpochSample[]
  evaluations: Record<'5' | '10' | '20', WindowEvaluation>
}

class SeededRng {
  private state: number
  private spare: number | null = null

  constructor(seed: number) {
    this.state = (Math.trunc(seed) >>> 0) || 1
  }

  random(): number {
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  randrange(max: number): number {
    return Math.floor(this.random() * max)
  }

  gauss(mean = 0, std = 1): number {
    if (this.spare !== null) {
      const value = this.spare
      this.spare = null
      return mean + std * value
    }
    let u = 0
    let v = 0
    while (u <= 1e-12) u = this.random()
    v = this.random()
    const mag = Math.sqrt(-2.0 * Math.log(u))
    const z0 = mag * Math.cos(2.0 * Math.PI * v)
    const z1 = mag * Math.sin(2.0 * Math.PI * v)
    this.spare = z1
    return mean + std * z0
  }

  sampleUnique(poolSize: number, count: number): number[] {
    const chosen = new Set<number>()
    while (chosen.size < count) {
      chosen.add(this.randrange(poolSize))
    }
    return [...chosen]
  }
}

function addDaysIso(baseIso: string, offsetDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays))
  return dt.toISOString().slice(0, 10)
}

export function simulate(input: SimulationInput = {}): SimulationResult {
  const config: SimulationConfig = {
    devices: Math.trunc(input.devices ?? 10),
    visits_per_day: Math.trunc(input.visits_per_day ?? 2),
    days: Math.trunc(input.days ?? 7),
    distribution: input.distribution ?? 'uniform',
    minutes: (input.minutes ?? 10) as Duration,
    stations: Math.trunc(input.stations ?? 25),
    repeat_probability: Number(input.repeat_probability ?? 0.2),
    seed: Math.trunc(input.seed ?? 42),
    start_date: input.start_date ?? '2000-01-01',
  }

  if (config.devices < 1 || config.devices > 10000) {
    throw new Error('devices must be between 1 and 10000')
  }
  if (config.visits_per_day < 1 || config.visits_per_day > 288) {
    throw new Error('visits_per_day must be between 1 and 288')
  }
  if (config.days < 1 || config.days > 365) {
    throw new Error('days must be between 1 and 365')
  }
  if (![5, 10, 20].includes(config.minutes)) {
    throw new Error('minutes must be 5, 10, or 20')
  }
  if (config.stations < 1 || config.stations > 10000) {
    throw new Error('stations must be between 1 and 10000')
  }
  if (config.repeat_probability < 0 || config.repeat_probability > 1) {
    throw new Error('repeat_probability must be between 0 and 1')
  }
  if (config.devices * config.days * config.visits_per_day > 50000) {
    throw new Error('Limit each experiment to 50,000 simulated visits')
  }
  if (config.visits_per_day * config.minutes > 1440) {
    throw new Error('Session duration exceeds available parking time')
  }

  const rng = new SeededRng(config.seed)
  const side = Math.ceil(Math.sqrt(config.stations))
  const totalSlots = Math.floor(1440 / config.minutes)
  const records: SimulatedVisit[] = []
  const visited = new Set<number>()
  const seen = new Set<string>()

  for (let device = 0; device < config.devices; device++) {
    let last: number | null = null
    for (let offset = 0; offset < config.days; offset++) {
      const day = addDaysIso(config.start_date, offset)
      const slots = rng.sampleUnique(totalSlots, config.visits_per_day).sort((a, b) => a - b)
      for (const slot of slots) {
        let station: number
        if (last !== null && rng.random() < config.repeat_probability) {
          station = last
        } else if (config.distribution === 'uniform') {
          station = rng.randrange(config.stations)
        } else {
          let attempts = 0
          station = 0
          while (attempts < 100) {
            attempts += 1
            const x = Math.floor(rng.gauss(side / 2, Math.max(0.5, side / 6)))
            const y = Math.floor(rng.gauss(side / 2, Math.max(0.5, side / 6)))
            const candidate = y * side + x
            if (x >= 0 && x < side && y >= 0 && y < side && candidate < config.stations) {
              station = candidate
              break
            }
          }
          if (attempts >= 100) {
            station = rng.randrange(config.stations)
          }
        }
        last = station
        const pairKey = `${device}:${station}`
        records.push({
          mode: 'SIMULATED',
          device,
          date: day,
          start_minute: slot * config.minutes,
          minutes: config.minutes,
          station,
          grid_x: station % side,
          grid_y: Math.floor(station / side),
          repeat: seen.has(pairKey),
        })
        seen.add(pairKey)
        visited.add(station)
      }
    }
  }

  return {
    mode: 'SIMULATED',
    config,
    station_coverage: visited.size / config.stations,
    repeat_visit_rate: records.length > 0 ? 1 - seen.size / records.length : 0,
    observations: records,
  }
}

interface SyntheticSignal {
  timeMs: number
  rawDb: number
  correctedDb: number | null
  azimuth: number | null
  elevation: number | null
  satellite: string
  valid: boolean
}

interface WindowRow {
  start: string
  day: string
  hourUtc: number
  minutes: Duration
  valid_count: number
  total_count: number
  satellite_count: number
  valid_rate: number
  coverage: number
  eligible: boolean
  mean_raw_db: number
  mean_corrected_db: number
  std_db: number
  mean_elevation: number
  az_sin: number
  az_cos: number
  fixed_sector_db: number | null
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

function pstdev(values: number[]): number {
  if (values.length === 0) return 0
  const m = mean(values)
  let acc = 0
  for (const v of values) {
    const diff = v - m
    acc += diff * diff
  }
  return Math.sqrt(acc / values.length)
}

function computeErrors(truth: number[], pred: number[]): ErrorMetrics {
  const n = truth.length
  if (n === 0) return { count: 0, mae: 0, rmse: 0 }
  let sumAbs = 0
  let sumSq = 0
  for (let i = 0; i < n; i++) {
    const err = truth[i] - pred[i]
    sumAbs += Math.abs(err)
    sumSq += err * err
  }
  return {
    count: n,
    mae: sumAbs / n,
    rmse: Math.sqrt(sumSq / n),
  }
}

function buildWindowRows(
  signals: SyntheticSignal[],
  minutes: Duration,
  minCoverage: number,
  sectorStart = 90,
  sectorEnd = 270,
): WindowRow[] {
  const bucketMs = minutes * 60 * 1000
  const buckets = new Map<number, SyntheticSignal[]>()

  for (const sig of signals) {
    const startMs = Math.floor(sig.timeMs / bucketMs) * bucketMs
    let arr = buckets.get(startMs)
    if (!arr) {
      arr = []
      buckets.set(startMs, arr)
    }
    arr.push(sig)
  }

  const sectorWidth = ((sectorEnd - sectorStart) % 360 + 360) % 360 || 360
  const sortedStarts = [...buckets.keys()].sort((a, b) => a - b)
  const rows: WindowRow[] = []

  for (const startMs of sortedStarts) {
    const batch = buckets.get(startMs)!
    const good = batch.filter((s) => s.valid && s.correctedDb !== null && s.azimuth !== null && s.elevation !== null)
    const slots = new Set<number>()
    const sats = new Set<string>()
    const rawVals: number[] = []
    const corrVals: number[] = []
    const elVals: number[] = []
    const azSins: number[] = []
    const azCoss: number[] = []
    const sectorVals: number[] = []

    for (const s of good) {
      slots.add(Math.floor((s.timeMs - startMs) / 15000))
      sats.add(s.satellite)
      rawVals.push(s.rawDb)
      corrVals.push(s.correctedDb!)
      elVals.push(s.elevation!)
      const azRad = (s.azimuth! * Math.PI) / 180
      azSins.push(Math.sin(azRad))
      azCoss.push(Math.cos(azRad))
      const relAz = (((s.azimuth! - sectorStart) % 360) + 360) % 360
      if (relAz < sectorWidth) {
        sectorVals.push(s.rawDb)
      }
    }

    const coverage = slots.size / (minutes * 4)
    const startIso = new Date(startMs).toISOString().replace('.000Z', '+00:00')
    rows.push({
      start: startIso,
      day: startIso.slice(0, 10),
      hourUtc: new Date(startMs).getUTCHours(),
      minutes,
      valid_count: good.length,
      total_count: batch.length,
      satellite_count: sats.size,
      valid_rate: batch.length > 0 ? good.length / batch.length : 0,
      coverage,
      eligible: coverage >= minCoverage && sats.size >= 2,
      mean_raw_db: mean(rawVals),
      mean_corrected_db: mean(corrVals),
      std_db: pstdev(corrVals),
      mean_elevation: mean(elVals),
      az_sin: mean(azSins),
      az_cos: mean(azCoss),
      fixed_sector_db: sectorVals.length > 0 ? mean(sectorVals) : null,
    })
  }

  return rows
}

function rowToFeatureVector(row: WindowRow): number[] {
  return [
    row.mean_raw_db,
    row.mean_corrected_db,
    row.std_db,
    row.mean_elevation,
    row.az_sin,
    row.az_cos,
    row.valid_count,
    row.satellite_count,
    row.valid_rate,
    row.coverage,
  ]
}

// Lightweight 8-unit single-hidden-layer MLP with StandardScaler and Adam optimization
function fitAndPredictMlp(
  xTrainRaw: number[][],
  yTrain: number[],
  xTestRaw: number[][],
  seed: number,
): number[] {
  const nTrain = xTrainRaw.length
  const d = xTrainRaw[0].length
  const hidden = 8

  // Standardize features using training split statistics only
  const means = new Array<number>(d).fill(0)
  const stds = new Array<number>(d).fill(1)
  for (let j = 0; j < d; j++) {
    let s = 0
    for (let i = 0; i < nTrain; i++) s += xTrainRaw[i][j]
    means[j] = s / nTrain
    let v = 0
    for (let i = 0; i < nTrain; i++) {
      const diff = xTrainRaw[i][j] - means[j]
      v += diff * diff
    }
    const sd = Math.sqrt(v / nTrain)
    stds[j] = sd > 1e-8 ? sd : 1
  }

  const scaleRow = (row: number[]) => row.map((val, j) => (val - means[j]) / stds[j])
  const xTrain = xTrainRaw.map(scaleRow)
  const xTest = xTestRaw.map(scaleRow)

  const yMean = mean(yTrain)
  const yStd = Math.max(pstdev(yTrain), 1e-6)
  const yNorm = yTrain.map((y) => (y - yMean) / yStd)

  const rng = new SeededRng(seed + 101)
  const scale1 = Math.sqrt(2 / (d + hidden))
  const scale2 = Math.sqrt(2 / (hidden + 1))

  // Flatten all parameters for clean Adam updates:
  // W1 (hidden * d), b1 (hidden), W2 (hidden), b2 (1)
  const pW1 = 0
  const pB1 = hidden * d
  const pW2 = pB1 + hidden
  const pB2 = pW2 + hidden
  const totalParams = pB2 + 1

  const params = new Float64Array(totalParams)
  for (let i = 0; i < hidden * d; i++) params[pW1 + i] = rng.gauss(0, scale1)
  for (let i = 0; i < hidden; i++) params[pW2 + i] = rng.gauss(0, scale2)

  const m = new Float64Array(totalParams)
  const v = new Float64Array(totalParams)
  const grad = new Float64Array(totalParams)
  const hAct = new Float64Array(hidden)

  const lr = 0.02
  const beta1 = 0.9
  const beta2 = 0.999
  const eps = 1e-8
  const l2 = 0.002
  const epochs = 450

  for (let ep = 1; ep <= epochs; ep++) {
    grad.fill(0)
    for (let i = 0; i < nTrain; i++) {
      const xi = xTrain[i]
      let out = params[pB2]
      for (let h = 0; h < hidden; h++) {
        let z = params[pB1 + h]
        const base = pW1 + h * d
        for (let j = 0; j < d; j++) {
          z += params[base + j] * xi[j]
        }
        const a = Math.tanh(z)
        hAct[h] = a
        out += params[pW2 + h] * a
      }
      const err = (out - yNorm[i]) * (2 / nTrain)
      grad[pB2] += err
      for (let h = 0; h < hidden; h++) {
        grad[pW2 + h] += err * hAct[h]
        const dh = err * params[pW2 + h] * (1 - hAct[h] * hAct[h])
        grad[pB1 + h] += dh
        const base = pW1 + h * d
        for (let j = 0; j < d; j++) {
          grad[base + j] += dh * xi[j]
        }
      }
    }

    // L2 penalty on weights (not biases)
    for (let i = 0; i < hidden * d; i++) grad[pW1 + i] += 2 * l2 * params[pW1 + i]
    for (let i = 0; i < hidden; i++) grad[pW2 + i] += 2 * l2 * params[pW2 + i]

    const b1c = 1 - Math.pow(beta1, ep)
    const b2c = 1 - Math.pow(beta2, ep)
    for (let k = 0; k < totalParams; k++) {
      m[k] = beta1 * m[k] + (1 - beta1) * grad[k]
      v[k] = beta2 * v[k] + (1 - beta2) * grad[k] * grad[k]
      const mHat = m[k] / b1c
      const vHat = v[k] / b2c
      params[k] -= (lr * mHat) / (Math.sqrt(vHat) + eps)
    }
  }

  return xTest.map((xi) => {
    let out = params[pB2]
    for (let h = 0; h < hidden; h++) {
      let z = params[pB1 + h]
      const base = pW1 + h * d
      for (let j = 0; j < d; j++) {
        z += params[base + j] * xi[j]
      }
      out += params[pW2 + h] * Math.tanh(z)
    }
    return out * yStd + yMean
  })
}

function evaluateWindowSize(
  signals: SyntheticSignal[],
  minutes: Duration,
  config: BenchmarkDemoConfig,
): WindowEvaluation {
  const minCoverage = 0.6
  const testFraction = 0.25
  const groups = new Map<string, WindowRow[]>()

  for (const row of buildWindowRows(signals, minutes, minCoverage)) {
    if (row.hourUtc >= config.midday_start_utc && row.hourUtc < config.midday_end_utc) {
      let list = groups.get(row.day)
      if (!list) {
        list = []
        groups.set(row.day, list)
      }
      list.push(row)
    }
  }

  const expected = Math.floor(((config.midday_end_utc - config.midday_start_utc) * 60) / minutes)
  const targets = new Map<string, number>()

  for (const [day, rows] of groups.entries()) {
    const covSum = rows.reduce((acc, r) => acc + r.coverage, 0)
    if (covSum >= minCoverage * expected) {
      const count = rows.reduce((acc, r) => acc + r.valid_count, 0)
      if (count > 0) {
        const weighted = rows.reduce(
          (acc, r) => acc + (r.valid_count > 0 ? r.mean_corrected_db * r.valid_count : 0),
          0,
        )
        targets.set(day, weighted / count)
      }
    }
  }

  const available: WindowRow[] = []
  for (const day of [...targets.keys()].sort()) {
    const rows = groups.get(day) ?? []
    for (const row of rows) {
      if (row.eligible) available.push(row)
    }
  }

  const eligibleDays = [...new Set(available.map((r) => r.day))].sort()
  let validSum = 0
  let totalSum = 0
  for (const rows of groups.values()) {
    for (const r of rows) {
      validSum += r.valid_count
      totalSum += r.total_count
    }
  }

  const summary: WindowEvaluation = {
    status: 'INSUFFICIENT_MATCHED_OBSERVATIONS',
    target: 'full_midday_corrected_db',
    eligible_dates: eligibleDays,
    window_count: available.length,
    valid_rate: totalSum > 0 ? validSum / totalSum : 0,
    effective_rate: groups.size > 0 ? available.length / (expected * groups.size) : 0,
  }

  const split = Math.floor(eligibleDays.length * (1 - testFraction))
  if (split < 2 || split === eligibleDays.length) {
    return summary
  }

  const splitDay = eligibleDays[split]
  const trainRows = available.filter((r) => r.day < splitDay)
  const testRows = available.filter((r) => r.day >= splitDay)

  const xTrain = trainRows.map(rowToFeatureVector)
  const yTrain = trainRows.map((r) => targets.get(r.day)!)
  const xTest = testRows.map(rowToFeatureVector)
  const yTest = testRows.map((r) => targets.get(r.day)!)

  const predMlp = fitAndPredictMlp(xTrain, yTrain, xTest, config.seed + minutes)
  const predGeo = testRows.map((r) => r.mean_corrected_db)

  const commonIdx: number[] = []
  for (let i = 0; i < testRows.length; i++) {
    if (testRows[i].fixed_sector_db !== null && Number.isFinite(testRows[i].fixed_sector_db)) {
      commonIdx.push(i)
    }
  }

  const commonWindows =
    commonIdx.length > 0
      ? {
          mlp: computeErrors(
            commonIdx.map((i) => yTest[i]),
            commonIdx.map((i) => predMlp[i]),
          ),
          geometry: computeErrors(
            commonIdx.map((i) => yTest[i]),
            commonIdx.map((i) => predGeo[i]),
          ),
          fixed_sector: computeErrors(
            commonIdx.map((i) => yTest[i]),
            commonIdx.map((i) => testRows[i].fixed_sector_db!),
          ),
        }
      : undefined

  return {
    ...summary,
    status: 'OK',
    training_dates: eligibleDays.slice(0, split),
    testing_dates: eligibleDays.slice(split),
    mlp: computeErrors(yTest, predMlp),
    geometry: computeErrors(yTest, predGeo),
    fixed_sector_rate: testRows.length > 0 ? commonIdx.length / testRows.length : 0,
    common_windows: commonWindows,
    test_series: testRows.map((row, idx) => ({
      start: row.start,
      truth_db: yTest[idx],
      mlp_db: predMlp[idx],
      geometry_db: predGeo[idx],
      fixed_sector_db: row.fixed_sector_db,
      valid_count: row.valid_count,
      coverage: row.coverage,
    })),
  }
}

export function benchmarkDemo(input: BenchmarkDemoInput = {}): BenchmarkDemoResult {
  const config: BenchmarkDemoConfig = {
    days: Math.trunc(input.days ?? 8),
    midday_start_utc: Math.trunc(input.midday_start_utc ?? 18),
    midday_end_utc: Math.trunc(input.midday_end_utc ?? 20),
    b0_db: Number(input.b0_db ?? 1.4),
    frame_bias_db: Number(input.frame_bias_db ?? 2.2),
    noise_db: Number(input.noise_db ?? 0.35),
    dropout_rate: Number(input.dropout_rate ?? 0.05),
    seed: Math.trunc(input.seed ?? 42),
  }

  if (config.days < 4 || config.days > 14) {
    throw new Error('days must be between 4 and 14')
  }
  if (config.midday_end_utc <= config.midday_start_utc) {
    throw new Error('Specify a positive midday UTC interval')
  }
  if (config.midday_end_utc - config.midday_start_utc > 4) {
    throw new Error('Keep synthetic demo midday interval within 4 hours')
  }

  const rng = new SeededRng(config.seed)
  const spanMinutes = (config.midday_end_utc - config.midday_start_utc) * 60
  const slots = spanMinutes * 4 // 15-second cadence
  const signals: SyntheticSignal[] = []
  const sampleEpochs: SyntheticEpochSample[] = []

  const baseEpochMs = Date.UTC(2025, 5, 1, config.midday_start_utc, 0, 0)

  for (let d = 0; d < config.days; d++) {
    const dayBase = 5.4 + 1.5 * Math.sin((2 * Math.PI * d) / Math.max(5, config.days - 1))
    const dayStartMs = baseEpochMs + d * 86400 * 1000
    for (let slot = 0; slot < slots; slot++) {
      const instantMs = dayStartMs + slot * 15000
      const frac = slot / Math.max(1, slots - 1)
      const satSpecs: Array<[string, number, number]> = [
        ['GPS-07', (95.0 + 130.0 * frac) % 360.0, 22.0 + 38.0 * Math.sin(Math.PI * frac)],
        ['GPS-12', (215.0 + 115.0 * frac) % 360.0, 18.0 + 34.0 * Math.cos(0.5 * Math.PI * frac)],
        [
          'GPS-24',
          (325.0 + 95.0 * frac) % 360.0,
          28.0 + 30.0 * Math.sin(0.5 * Math.PI * (1 - frac)),
        ],
      ]

      for (const [sat, az, el] of satSpecs) {
        const valid = rng.random() >= config.dropout_rate
        const frameDb =
          config.frame_bias_db *
          (0.6 * Math.cos(((az - 140.0) * Math.PI) / 180) + 0.4 * (1.0 - el / 90.0))
        const canopyGeom =
          0.85 * (1.0 - Math.sin((el * Math.PI) / 180)) +
          0.45 * Math.sin(((az - 180.0) * Math.PI) / 180)
        const corrected = dayBase + canopyGeom + rng.gauss(0.0, config.noise_db)
        const raw = corrected + config.b0_db + frameDb

        signals.push({
          timeMs: instantMs,
          satellite: sat,
          rawDb: raw,
          correctedDb: valid ? corrected : null,
          azimuth: valid ? az : null,
          elevation: valid ? el : null,
          valid,
        })

        if (d === 0 && sat === 'GPS-07' && slot % 8 === 0) {
          const refCn0 = 46.5 - 3.5 * (1.0 - Math.sin((el * Math.PI) / 180))
          sampleEpochs.push({
            time: new Date(instantMs).toISOString().replace('.000Z', '+00:00'),
            satellite: sat,
            azimuth: Number(az.toFixed(1)),
            elevation: Number(el.toFixed(1)),
            reference_cn0_dbhz: Number(refCn0.toFixed(2)),
            test_cn0_dbhz: Number((refCn0 - raw).toFixed(2)),
            raw_db: Number(raw.toFixed(3)),
            b0_db: config.b0_db,
            frame_db: Number(frameDb.toFixed(3)),
            corrected_db: valid ? Number(corrected.toFixed(3)) : null,
            valid,
          })
        }
      }
    }
  }

  return {
    mode: 'SIMULATED_BENCHMARK',
    synthetic: true,
    notice:
      'Synthetic paired UM980 benchmark run in memory with lightweight 8-unit MLP; no database rows written.',
    target: 'full_midday_corrected_db',
    config,
    sample_epochs: sampleEpochs,
    evaluations: {
      '5': evaluateWindowSize(signals, 5, config),
      '10': evaluateWindowSize(signals, 10, config),
      '20': evaluateWindowSize(signals, 20, config),
    },
  }
}
