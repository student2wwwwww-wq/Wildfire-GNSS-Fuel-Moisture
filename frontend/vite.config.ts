import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function readLocalAdminToken(): string | undefined {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN.trim()
  const envPath = path.resolve(import.meta.dirname, '..', '.env')
  if (!fs.existsSync(envPath)) return undefined
  for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx > 0 && trimmed.slice(0, idx).trim() === 'ADMIN_TOKEN') {
      return trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    }
  }
  return undefined
}

const adminToken = readLocalAdminToken()

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            if (adminToken && !proxyReq.getHeader('authorization')) {
              proxyReq.setHeader('Authorization', `Bearer ${adminToken}`)
            }
          })
        },
      },
    },
  },
})
