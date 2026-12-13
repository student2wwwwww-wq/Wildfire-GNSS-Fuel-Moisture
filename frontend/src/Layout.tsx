import './explore.css'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Car,
  Flame,
  KeyRound,
  Map as MapIcon,
  Radio,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { fetchHealth, getSessionToken, setSessionToken } from './api'
import type { HealthResponse } from './types'

export default function Layout() {
  const { pathname } = useLocation()
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [sseState, setSseState] = useState<'connecting' | 'open' | 'closed'>('connecting')
  const [showTokenBox, setShowTokenBox] = useState(false)
  const [tokenDraft, setTokenDraft] = useState(import.meta.env.MODE === 'judges' ? '' : getSessionToken())

  useEffect(() => {
    if (import.meta.env.MODE === 'judges') return
    let active = true
    fetchHealth()
      .then((h) => {
        if (!active) return
        setHealth(h)
        setHealthError(null)
      })
      .catch((err) => {
        if (active) setHealthError(err instanceof Error ? err.message : 'Offline')
      })

    const es = new EventSource('/api/v1/events/stream?after=0')
    es.onopen = () => {
      if (active) setSseState('open')
    }
    es.onerror = () => {
      if (active) setSseState('closed')
    }
    const closeStream = () => es.close()
    window.addEventListener('beforeunload', closeStream)
    return () => {
      active = false
      window.removeEventListener('beforeunload', closeStream)
      es.close()
    }
  }, [])

  function handleSaveToken(e: React.FormEvent) {
    e.preventDefault()
    setSessionToken(tokenDraft)
    setShowTokenBox(false)
    window.location.reload()
  }

  return (
    <div className="app-shell">
      <div className="main-area">
        <header className="field-nav">
          <NavLink className="field-logo" to="/"><Flame size={27} fill="#ff713d" color="#ff713d"/>Firewatch <small>GNSS</small></NavLink>
          <nav aria-label="Choose experience" className="mode-tabs">
            <NavLink to="/" end><Car/>Play</NavLink>
            <NavLink to="/map" className={pathname!=='/'?'active':''}><MapIcon/>Explore</NavLink>
          </nav>
          {import.meta.env.MODE === 'judges' ? <NavLink to="/project">Project</NavLink> : <button type="button" onClick={() => setShowTokenBox(v => !v)}
            title={healthError || 'API authentication and stream status'}>
            {health && sseState === 'open' ? <Wifi size={16} color="#71e0bf"/> : <WifiOff size={16}/>}
            {health ? (sseState === 'open' ? 'Connected' : 'API online') : healthError ? 'Offline' : 'Connecting'}
            <KeyRound size={13}/>
          </button>}
        </header>
        {pathname!=='/' && <nav className="explore-nav" aria-label="Explore research">
          <NavLink to="/map"><MapIcon/>Field map</NavLink>
          <NavLink to="/analysis"><BarChart3/>Evidence</NavLink>
          <NavLink to="/crowdsourcing"><Activity/>Simulation lab</NavLink>
          <NavLink to="/hardware"><Radio/>Hardware</NavLink>
          <NavLink to="/overview">Overview</NavLink>
        </nav>}
        {import.meta.env.MODE !== 'judges' && showTokenBox && (
          <form
            onSubmit={handleSaveToken}
            className="bg-white border-bottom px-4 py-2 d-flex align-items-center gap-2 flex-wrap"
          >
            <span className="small text-muted">
              Optional Bearer token (Vite dev proxy authenticates automatically from local <code>.env</code>):
            </span>
            <input
              type="password"
              className="form-control form-control-sm"
              style={{ maxWidth: 280 }}
              placeholder="Paste ADMIN_TOKEN if needed"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
            />
            <button type="submit" className="btn btn-sm btn-primary">
              Save to Session
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => {
                setTokenDraft('')
                setSessionToken('')
                setShowTokenBox(false)
              }}
            >
              Clear
            </button>
          </form>
        )}

        <main key={pathname} className="content-scroll">
          {import.meta.env.MODE === 'judges' && <div className="public-note">Public edition · Historical data snapshot · Simulations run in your browser</div>}
          <Outlet />
        </main>
      </div>
    </div>
  )
}

