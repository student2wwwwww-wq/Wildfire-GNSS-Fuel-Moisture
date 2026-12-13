import test from 'node:test'
import assert from 'node:assert/strict'
import { benchmarkDemo, simulate } from './crowd.ts'
import {
  computeNmriLfmcCorrelation,
  DRYAD_FIELD_SITES,
  getSitesByPrefix,
  haversineMeters,
  PBO_H2O_SITES,
} from './archiveData.ts'

test('simulate is deterministic and computes valid coverage & repeat metrics', () => {
  const a = simulate({
    devices: 20,
    visits_per_day: 2,
    days: 5,
    distribution: 'clustered',
    minutes: 10,
    stations: 25,
    repeat_probability: 0.35,
    seed: 42,
  })
  const b = simulate({
    devices: 20,
    visits_per_day: 2,
    days: 5,
    distribution: 'clustered',
    minutes: 10,
    stations: 25,
    repeat_probability: 0.35,
    seed: 42,
  })

  assert.equal(a.mode, 'SIMULATED')
  assert.equal(a.observations.length, 200)
  assert.deepEqual(a.observations, b.observations)
  assert.ok(a.station_coverage > 0 && a.station_coverage <= 1)
  assert.ok(a.repeat_visit_rate >= 0 && a.repeat_visit_rate <= 1)
})

test('simulate rejects excessive visit counts', () => {
  assert.throws(
    () =>
      simulate({
        devices: 1000,
        visits_per_day: 10,
        days: 10,
      }),
    /50,000/,
  )
})

test('benchmarkDemo trains 5/10/20-minute MLP models and produces finite predictions', () => {
  const res = benchmarkDemo({
    days: 8,
    midday_start_utc: 18,
    midday_end_utc: 20,
    b0_db: 1.4,
    frame_bias_db: 2.2,
    noise_db: 0.35,
    dropout_rate: 0.05,
    seed: 42,
  })

  assert.equal(res.mode, 'SIMULATED_BENCHMARK')
  assert.equal(res.synthetic, true)
  assert.ok(res.sample_epochs.length > 10)

  for (const key of ['5', '10', '20'] as const) {
    const ev = res.evaluations[key]
    assert.equal(ev.status, 'OK', `expected OK evaluation for ${key}m`)
    assert.ok(ev.mlp && Number.isFinite(ev.mlp.rmse) && ev.mlp.rmse >= 0)
    assert.ok(ev.geometry && Number.isFinite(ev.geometry.rmse))
    assert.ok(ev.common_windows && ev.common_windows.fixed_sector.rmse > 0)
    assert.ok(ev.test_series && ev.test_series.length > 0)
  }
})

test('station catalog contains verified PBO H2O and Dryad field coordinates', () => {
  assert.equal(PBO_H2O_SITES.length, 13)
  assert.ok(DRYAD_FIELD_SITES.length >= 25)
  assert.equal(getSitesByPrefix('dryad_model').length, 89)
  assert.equal(getSitesByPrefix('zenodo_nmri').length, 281)

  const ctdm = PBO_H2O_SITES.find((s) => s.id === 'pbo_h2o:ctdm')!
  const bitter = DRYAD_FIELD_SITES.find((s) => s.id.startsWith('dryad_field:bitter_canyon_castaic'))!
  const dist = haversineMeters(ctdm.lat, ctdm.lon, bitter.lat, bitter.lon)
  assert.ok(dist > 1800 && dist < 1950, `expected ~1870m, got ${dist}`)
})

test('NMRI-LFMC correlation enforces strict 1 km / allow_unknown policy and supports 2 km exploratory query', () => {
  const strict = computeNmriLfmcCorrelation({
    site_id: 'pbo_h2o:ctdm',
    species: 'chamise',
    max_distance_m: 1000,
    max_hours: 24,
    allow_unknown: false,
  })
  assert.equal(strict.status, 'INSUFFICIENT_MATCHED_OBSERVATIONS')
  assert.equal(strict.matched_count, 0)

  const exploratory = computeNmriLfmcCorrelation({
    site_id: 'pbo_h2o:ctdm',
    species: 'chamise',
    max_distance_m: 2000,
    max_hours: 24,
    allow_unknown: true,
  })
  assert.equal(exploratory.status, 'OK')
  assert.equal(exploratory.matched_count, 245)
  assert.ok(exploratory.stats.pearson && exploratory.stats.pearson > 0.4)
  assert.ok(exploratory.anomalies.pearson !== undefined)
  assert.ok(exploratory.seasonal.MAM.status === 'OK')
  assert.ok(exploratory.lags['7'].status === 'OK')
})
