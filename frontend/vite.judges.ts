import { defineConfig } from 'vite'
import fs from 'node:fs'
import react from '@vitejs/plugin-react'

// Isolated public build. No development proxy, .env loading or research API.
// Includes safe PWA manifest, offline Service Worker, and generated icons.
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
      // Copy curated public PWA assets for installable offline iPhone/mobile experience
      fs.copyFileSync('public/manifest.webmanifest', 'dist/judges/manifest.webmanifest')
      fs.copyFileSync('public/sw.js', 'dist/judges/sw.js')
      fs.copyFileSync('public/icon.svg', 'dist/judges/icon.svg')
      if (fs.existsSync('public/icons')) {
        fs.cpSync('public/icons', 'dist/judges/icons', { recursive: true })
      }
      fs.writeFileSync('dist/judges/.nojekyll', '')
    },
  }],
  build: { outDir: 'dist/judges', sourcemap: false },
})
