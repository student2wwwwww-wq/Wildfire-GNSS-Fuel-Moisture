import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Isolated public build. No development proxy, .env loading or research API.
export default defineConfig({
  base: './',
  envDir: false,
  publicDir: false,
  plugins: [react(), {
    name: 'judges-entry',
    transformIndexHtml: { order: 'pre', handler: html => html.replace(/<link rel="icon"[^>]*>/, '') },
  }],
  resolve: { alias: [{ find: /^\.\/App\.tsx$/, replacement: './Judges.tsx' }] },
  build: { outDir: 'dist/judges', sourcemap: false },
})
