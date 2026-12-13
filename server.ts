import path from 'node:path'
import express from 'express'
import { createApiRouter } from './server/api.ts'

const PORT = Number(process.env.PORT || 3000)
const HOST = '0.0.0.0'
const IS_PROD = process.env.NODE_ENV === 'production'
const FRONTEND_ROOT = path.resolve(process.cwd(), 'frontend')
const DIST_DIR = path.join(FRONTEND_ROOT, 'dist')

async function startServer() {
  const app = express()
  app.use(express.json({ limit: '2mb' }))

  app.use('/api/v1', createApiRouter())

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite')
    const vite = await createViteServer({
      root: FRONTEND_ROOT,
      configFile: path.join(FRONTEND_ROOT, 'vite.config.ts'),
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
      },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    app.use(express.static(DIST_DIR))
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'))
    })
  }

  app.listen(PORT, HOST, () => {
    console.log(`Firewatch GNSS server listening on http://${HOST}:${PORT}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
