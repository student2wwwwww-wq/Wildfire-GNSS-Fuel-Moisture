import { defineConfig } from 'vite'
import fs from 'node:fs'
import react from '@vitejs/plugin-react'

// Isolated public build. No development proxy, .env loading or research API.
export default defineConfig({
  base: './',
  envDir: false,
  mode: 'judges',
  publicDir: false,
  plugins: [react(), {
    name: 'judges-entry',
    closeBundle() {
      if (!fs.existsSync('build/snapshot/network.json')) throw new Error('Run scripts/export_judges.py first')
      fs.cpSync('build/snapshot', 'dist/judges/snapshot', { recursive: true })
      fs.copyFileSync('../app/crowd.py', 'dist/judges/crowd.py')
      fs.writeFileSync('dist/judges/.nojekyll', '')
    },
    transformIndexHtml: { order: 'pre', handler: html => html.replace(/<link rel="icon"[^>]*>/, '') },
  }],
  build: { outDir: 'dist/judges', sourcemap: false },
})
