import express from 'express'
import type { Request, Response } from 'express'
import {
  computeNmriLfmcCorrelation,
  getLiveOrFallbackFires,
  getSitesByPrefix,
  getSystemStatus,
  SOURCE_CATALOG,
} from './archiveData.ts'
import { benchmarkDemo, simulate } from './crowd.ts'
import type { BenchmarkDemoInput, SimulationInput } from './crowd.ts'

export function createApiRouter(): express.Router {
  const router = express.Router()

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', version: '1.0.0' })
  })

  router.get('/sources', (_req: Request, res: Response) => {
    res.json(SOURCE_CATALOG)
  })

  router.get('/sources/status', async (_req: Request, res: Response) => {
    const status = await getSystemStatus()
    res.json(status)
  })

  router.get('/system/status', async (_req: Request, res: Response) => {
    const status = await getSystemStatus()
    res.json(status)
  })

  router.get('/sites', (req: Request, res: Response) => {
    const prefix = typeof req.query.prefix === 'string' ? req.query.prefix : undefined
    const limit = Number(req.query.limit ?? 500)
    const sites = getSitesByPrefix(prefix, Number.isFinite(limit) ? limit : 500)
    res.json({ crs: 'EPSG:4326', count: sites.length, sites })
  })

  router.get('/devices', (_req: Request, res: Response) => {
    res.json([])
  })

  router.get('/vehicles/capabilities', (_req: Request, res: Response) => {
    res.json([])
  })

  router.get('/vehicles/sessions', (_req: Request, res: Response) => {
    res.json([])
  })

  router.get('/fires', async (req: Request, res: Response) => {
    const source = typeof req.query.source === 'string' ? req.query.source : 'firms'
    const limit = Math.max(1, Math.min(2000, Number(req.query.limit ?? 600) || 600))
    const ctx = await getLiveOrFallbackFires()
    const raw =
      source === 'calfire' ? ctx.calfire : source === 'firms_us' ? ctx.firmsUs : ctx.firmsCa
    const records = raw.slice(0, limit)
    res.json({
      crs: 'EPSG:4326',
      latest_timestamp: records[0]?.time ?? null,
      count: records.length,
      valid_count: records.filter((r) => r.quality).length,
      records,
    })
  })

  router.get('/analysis/transmissometry', (_req: Request, res: Response) => {
    res.json({
      crs: 'EPSG:4326',
      latest_timestamp: null,
      count: 0,
      valid_count: 0,
      records: [],
    })
  })

  router.get('/analysis/gnss-ir', (_req: Request, res: Response) => {
    res.json({
      crs: 'EPSG:4326',
      latest_timestamp: null,
      count: 0,
      valid_count: 0,
      records: [],
    })
  })

  router.get('/analysis/nmri-lfmc', (req: Request, res: Response) => {
    const siteId = typeof req.query.site_id === 'string' ? req.query.site_id : 'pbo_h2o:ctdm'
    const species = typeof req.query.species === 'string' ? req.query.species : 'chamise'
    const maxDistanceM = Number(req.query.max_distance_m ?? 1000)
    const maxHours = Number(req.query.max_hours ?? 24)
    const allowUnknown = String(req.query.allow_unknown ?? 'false') === 'true'

    try {
      const result = computeNmriLfmcCorrelation({
        site_id: siteId,
        species,
        max_distance_m: Number.isFinite(maxDistanceM) ? maxDistanceM : 1000,
        max_hours: Number.isFinite(maxHours) ? maxHours : 24,
        allow_unknown: allowUnknown,
      })
      res.json(result)
    } catch (err) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid query' })
    }
  })

  router.post('/analysis/simulate', (req: Request, res: Response) => {
    try {
      const result = simulate((req.body ?? {}) as SimulationInput)
      res.json(result)
    } catch (err) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Simulation failed' })
    }
  })

  router.post('/analysis/crowdsourcing/demo', (req: Request, res: Response) => {
    try {
      const result = benchmarkDemo((req.body ?? {}) as BenchmarkDemoInput)
      res.json(result)
    } catch (err) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Benchmark failed' })
    }
  })

  router.get('/events/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders?.()

    const after = Number(req.query.after ?? 0) || 0
    const initialEvents = [
      { id: 1, payload: { source: 'pbo_h2o', count: 42458, mode: 'historical' } },
      { id: 2, payload: { source: 'dryad_field', count: 9657, mode: 'historical' } },
      { id: 3, payload: { source: 'firms', count: 138, mode: 'context' } },
      { id: 4, payload: { source: 'calfire', count: 545, mode: 'context' } },
    ]
    for (const evt of initialEvents) {
      if (evt.id > after) {
        res.write(`id: ${evt.id}\nevent: data-update\ndata: ${JSON.stringify(evt.payload)}\n\n`)
      }
    }

    const keepalive = setInterval(() => {
      res.write(': keepalive\n\n')
    }, 15000)

    req.on('close', () => {
      clearInterval(keepalive)
    })
  })

  return router
}
