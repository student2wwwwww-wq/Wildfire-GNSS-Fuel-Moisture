import './explore.css'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  BookOpen,
  Car,
  Flame,
  FlaskConical,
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

  const isExploreGroup = pathname === '/map' || pathname === '/analysis'
  const isResearchGroup =
    pathname === '/crowdsourcing' || pathname === '/hardware' || pathname === '/overview'

  return (
    <div className="app-shell">
      <div className="main-area">
        <header className="field-nav">
          <NavLink className="field-logo" to="/">
            <Flame size={25} fill="#FF703D" color="#FF703D" />
            Firewatch <small>GNSS</small>
          </NavLink>
          <nav aria-label="Primary navigation" className="mode-tabs">
            <NavLink to="/" end>
              <Car />
              Play
            </NavLink>
            <NavLink to="/map" className={isExploreGroup ? 'active' : ''}>
              <MapIcon />
              Explore
            </NavLink>
            <NavLink to="/crowdsourcing" className={isResearchGroup ? 'active' : ''}>
              <FlaskConical />
              Research
            </NavLink>
            <NavLink to="/project">
              <BookOpen />
              About
            </NavLink>
          </nav>
          {import.meta.env.MODE === 'judges' ? (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 650,
                color: '#8de3bf',
                whiteSpace: 'nowrap',
              }}
              className="d-none d-md-inline"
            >
              Every Car Can Help.
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowTokenBox((v) => !v)}
              title={healthError || 'API authentication and stream status'}
            >
              {health && sseState === 'open' ? <Wifi size={16} color="#71e0bf" /> : <WifiOff size={16} />}
              {health ? (sseState === 'open' ? 'Connected' : 'API online') : healthError ? 'Offline' : 'Connecting'}
              <KeyRound size={13} />
            </button>
          )}
        </header>

        {(isExploreGroup || isResearchGroup) && (
          <nav className="explore-nav" aria-label="Research and data views">
            <NavLink to="/map">
              <MapIcon />
              Real Monitoring Map
            </NavLink>
            <NavLink to="/analysis">
              <BarChart3 />
              NMRI–LFMC Evidence
            </NavLink>
            <NavLink to="/crowdsourcing">
              <Activity />
              MLP Simulation Lab
            </NavLink>
            <NavLink to="/hardware">
              <Radio />
              UM980 &amp; Vehicle Hardware
            </NavLink>
            <NavLink to="/overview">Network &amp; Data Sources</NavLink>
          </nav>
        )}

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
          {import.meta.env.MODE === 'judges' && pathname !== '/' && (
            <div className="public-note">
              Public edition · Real historical archive snapshot · Simulations run offline in your browser
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
