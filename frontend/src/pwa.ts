// Safe Service Worker registration for offline PWA support (skips local Vite dev server HMR conflicts).

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  // Register on production builds (including GitHub Pages judges edition & Capacitor preview)
  if (!import.meta.env.PROD) return

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch(() => {
        // Non-fatal in environments restricting service workers
      })
  })
}
