import { useEffect, useMemo, useState } from 'react'
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  useMap,
  TileLayer,
} from 'react-leaflet'
import { AlertTriangle, Layers, RefreshCw } from 'lucide-react'
import { fetchFires, fetchSites } from './api'
import { fetchLiveFireContext } from './liveContext'
import { ModeBadge } from './components/ModeBadge'
import type { FireRecord, SiteRecord } from './types'

import { Link } from 'react-router-dom'
import summaries from './stationSummary.json'

const colors = {pbo:'#0369a1', dryad:'#047857', firms:'#c02626', calfire:'#b45309'}
const titles = {pbo:'GNSS reflections', dryad:'Foliage samples', firms:'Satellite hotspot', calfire:'Fire incident'}
type Layer = keyof typeof colors
type Point = (SiteRecord | FireRecord) & {layer:Layer; name:string}
function Focus({point}:{point:Point|null}){
  const map=useMap()
  useEffect(()=>{
    if(point)map.flyTo([point.lat,point.lon],Math.max(map.getZoom(),10),{duration:0.45})
  },[point,map])
  return null
}
function PointDetails({point}:{point:Point}){
  const rows=summaries.filter(r=>r.site_id===point.id)
  return <div className="point-info">
    <div className="eyebrow" style={{color:colors[point.layer]}}>{titles[point.layer]}</div>
    <h3>{point.name}</h3>
    <small>{point.lat.toFixed(4)}, {point.lon.toFixed(4)}</small>
    {rows.map(row=>{
      const nmri=row.metric==='NMRI'
      const format=(n:number)=>nmri?n.toFixed(4):n.toFixed(1)+'%'
      return <section key={row.metric}>
        <b>{nmri?'PBO H2O · NMRI':row.metric.replaceAll('_',' ')+' · LFMC'}</b>
        <div className="reading">{format(row.average)} <small>mean</small></div>
        <div>Range {format(row.low)} to {format(row.high)}</div>
        <div>{row.n.toLocaleString('en-US')} {nmri?'daily records':'field samples'}</div>
        <small>{row.first} to {row.last}</small>
      </section>
    })}
    {'time' in point ? <section>
      <b>{point.layer==='firms'?'NASA FIRMS · VIIRS N20 (24h)':'CAL FIRE'}</b>
      <div>{point.layer==='firms'?'Detected':'Started'} {point.time.slice(0,16).replace('T',' ')} UTC</div>
      {point.layer==='firms' && <>
        <div>Confidence: {String(point.metadata?.confidence??'Unavailable')}</div>
        {point.metadata?.frp !== undefined && <div>Fire Radiative Power (FRP): {String(point.metadata.frp)} MW</div>}
        {point.metadata?.bright_ti4 !== undefined && <div>Brightness TI4: {String(point.metadata.bright_ti4)} K</div>}
        {point.metadata?.daynight !== undefined && <div>Pass: {point.metadata.daynight === 'D' ? 'Daytime' : 'Nighttime'}</div>}
      </>}
    </section> : <>
      {!rows.length && <p>No archived summary for this station.</p>}
      <Link className="btn btn-primary mt-2" to={point.layer==='pbo'?'/analysis?site='+encodeURIComponent(point.id)+'&radius=15000':'/analysis'}>{point.layer==='pbo'?'Compare nearby foliage · 15 km':'Explore the Chamise example'}</Link>
    </>}
  </div>
}

export default function GeospatialMap() {
  const [pboSites, setPboSites] = useState<SiteRecord[]>([])
  const [dryadSites, setDryadSites] = useState<SiteRecord[]>([])
  const [firmsCa, setFirmsCa] = useState<FireRecord[]>([])
  const [firmsUs, setFirmsUs] = useState<FireRecord[]>([])
  const [calfireFires, setCalfireFires] = useState<FireRecord[]>([])
  const [liveMeta, setLiveMeta] = useState<{ live: boolean; fetchedAt: string | null }>({
    live: false,
    fetchedAt: null,
  })
  const [refreshing, setRefreshing] = useState(false)
  const [layers, setLayers] = useState({
    pbo: true,
    dryad: true,
    firms: true,
    usWideFirms: false,
    calfire: false,
    closestLink: true,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const firmsFires = layers.usWideFirms && firmsUs.length > 0 ? firmsUs : firmsCa

  useEffect(() => {
    let active = true
    Promise.all([
      fetchSites('pbo_h2o', 500),
      fetchSites('dryad_field', 500),
      fetchFires('firms', 600),
      fetchFires('calfire', 600),
      fetchLiveFireContext(false),
    ])
      .then(([pbo, dryad, firms, calfire, liveCtx]) => {
        if (!active) return
        setPboSites(pbo.sites)
        setDryadSites(dryad.sites)
        if (liveCtx) {
          setFirmsCa(liveCtx.firmsCa.length > 0 ? liveCtx.firmsCa : firms.records.filter((r) => r.quality))
          setFirmsUs(liveCtx.firmsUs)
          setCalfireFires(liveCtx.calfire.length > 0 ? liveCtx.calfire : calfire.records.filter((r) => r.quality))
          setLiveMeta({ live: true, fetchedAt: liveCtx.fetchedAt })
        } else {
          setFirmsCa(firms.records.filter((r) => r.quality))
          setFirmsUs([])
          setCalfireFires(calfire.records.filter((r) => r.quality))
          setLiveMeta({ live: false, fetchedAt: null })
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load geospatial layers')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function handleRefreshLive() {
    setRefreshing(true)
    try {
      const liveCtx = await fetchLiveFireContext(true)
      if (liveCtx) {
        if (liveCtx.firmsCa.length > 0) setFirmsCa(liveCtx.firmsCa)
        if (liveCtx.firmsUs.length > 0) setFirmsUs(liveCtx.firmsUs)
        if (liveCtx.calfire.length > 0) setCalfireFires(liveCtx.calfire)
        setLiveMeta({ live: true, fetchedAt: liveCtx.fetchedAt })
      }
    } finally {
      setRefreshing(false)
    }
  }

  const closestPair = useMemo(() => {
    const ctdm = pboSites.find((s) => s.id === 'pbo_h2o:ctdm')
    const bitter = dryadSites.find((s) => s.id.startsWith('dryad_field:bitter_canyon_castaic'))
    if (!ctdm || !bitter) return null
    return { ctdm, bitter }
  }, [pboSites, dryadSites])

  const [selection,setSelection]=useState('pbo:pbo_h2o:ctdm')
  const [focus,setFocus]=useState<Point|null>(null)
  const points=useMemo(()=>{
    const all:Point[]=[]
    function add(layer:Layer,items:(SiteRecord|FireRecord)[]){
      if(!layers[layer])return
      items.forEach((p,i)=>{
        const name='time' in p ? (layer==='firms'?'Hotspot '+(i+1):String(p.metadata?.name||'Incident '+(i+1))) : p.id.split(':')[1].replaceAll('_',' ')
        all.push({...p,layer,name})
      })
    }
    add('pbo',pboSites);add('dryad',dryadSites);add('firms',firmsFires);add('calfire',calfireFires)
    return all
  },[pboSites,dryadSites,firmsFires,calfireFires,layers])
  const keyOf=(p:Point)=>p.layer+':'+p.id
  const selected=points.find(p=>keyOf(p)===selection)??points.find(p=>p.id==='pbo_h2o:ctdm')??points[0]
  function select(p:Point,zoom=false){
    setSelection(keyOf(p))
    if(zoom)setFocus({...p})
  }
  return (
    <div className="d-flex flex-column gap-3">
      <div>
        <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap mb-1">
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <h2 className="h4 fw-bold mb-0">Where are the monitoring gaps?</h2>
            <ModeBadge mode="historical" label="HISTORICAL STATIONS" />
            <ModeBadge
              mode={liveMeta.live ? 'live' : 'context'}
              label={
                liveMeta.live
                  ? `LIVE FIRMS 24H · ${liveMeta.fetchedAt ? liveMeta.fetchedAt.slice(11, 16) + ' UTC' : 'AUTO'}`
                  : 'WILDFIRE CONTEXT'
              }
            />
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1"
            onClick={handleRefreshLive}
            disabled={refreshing}
          >
            <RefreshCw size={13} />
            {refreshing ? 'Refreshing…' : 'Refresh Live FIRMS'}
          </button>
        </div>
        <p className="text-muted small mb-0">
          Tap a colored point or pick a location from the list. Blue shows GNSS reflections, green shows fuel moisture, and red/orange show live NASA FIRMS VIIRS NOAA-20 24h hotspots &amp; CAL FIRE context (auto-refreshed every 15 min).
        </p>
      </div>

      {error && (
        <div className="alert alert-danger py-2 small d-flex align-items-center gap-2 mb-0">
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="sci-card">
        <div className="sci-card-header">
          <div className="d-flex align-items-center gap-2">
            <Layers size={16} color="#0284c7" />
            <span className="fw-bold small">Map Layers</span>
          </div>
          <div className="d-flex align-items-center gap-3 flex-wrap small">
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.pbo}
                onChange={(e) => setLayers({ ...layers, pbo: e.target.checked })}
              />
              <span style={{ color: '#0284c7', fontWeight: 700 }}>●</span>
              <span>PBO H2O NMRI ({pboSites.length})</span>
            </label>
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.dryad}
                onChange={(e) => setLayers({ ...layers, dryad: e.target.checked })}
              />
              <span style={{ color: '#059669', fontWeight: 700 }}>●</span>
              <span>Dryad LFMC Field ({dryadSites.length})</span>
            </label>
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.firms}
                onChange={(e) => setLayers({ ...layers, firms: e.target.checked })}
              />
              <span style={{ color: '#dc2626', fontWeight: 700 }}>●</span>
              <span>
                NASA FIRMS N20 ({firmsFires.length.toLocaleString()})
              </span>
            </label>
            {firmsUs.length > firmsCa.length && (
              <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={layers.usWideFirms}
                  onChange={(e) => setLayers({ ...layers, usWideFirms: e.target.checked, firms: true })}
                />
                <span>All U.S. &amp; Border 24h ({firmsUs.length.toLocaleString()})</span>
              </label>
            )}
            <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={layers.calfire}
                onChange={(e) => setLayers({ ...layers, calfire: e.target.checked })}
              />
              <span style={{ color: '#d97706', fontWeight: 700 }}>●</span>
              <span>CAL FIRE Context ({calfireFires.length})</span>
            </label>
            {closestPair && (
              <label className="d-inline-flex align-items-center gap-1" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={layers.closestLink}
                  onChange={(e) => setLayers({ ...layers, closestLink: e.target.checked })}
                />
                <span>Nearest Pair (ctdm ↔ bitter_canyon · 1.87 km)</span>
              </label>
            )}
          </div>
        </div>

        <div className="sci-card-body p-2">
          {loading ? (
            <div className="p-5 text-center text-muted small">Loading WGS84 layers...</div>
          ) : (
            <div className="map-explorer">
            <aside className="point-panel">
              {selected ? <>
                <label htmlFor="pick-station">Inspect a location</label>
                <select className="form-select my-2" id="pick-station" value={keyOf(selected)} onChange={e=>select(points.find(p=>keyOf(p)===e.target.value)!,true)}>
                  {(Object.keys(colors) as Layer[]).map(layer=>layers[layer] && <optgroup label={titles[layer]} key={layer}>
                    {points.filter(p=>p.layer===layer).slice(0, 250).map(p=><option key={keyOf(p)} value={keyOf(p)}>{p.name}</option>)}
                  </optgroup>)}
                </select>
                <PointDetails point={selected}/>
                <button className="btn btn-sm btn-outline-dark mt-2" onClick={()=>select(selected,true)}>Zoom to point</button>
              </> : <p>Turn on a layer to inspect locations.</p>}
            </aside>
            <div className="map-container">
              <MapContainer
                center={[34.75, -119.6]}
                zoom={8}
                preferCanvas
                scrollWheelZoom
                style={{ height: '100%', width: '100%' }}
              >
                <TileLayer
                  attribution="&copy; OpenStreetMap contributors"
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                {layers.closestLink && layers.dryad && layers.pbo && closestPair && (
                  <Polyline
                    positions={[
                      [closestPair.ctdm.lat, closestPair.ctdm.lon],
                      [closestPair.bitter.lat, closestPair.bitter.lon],
                    ]}
                    pathOptions={{ color: '#7c3aed', weight: 3, dashArray: '6 5' }}
                  >
                    <Popup>
                      <strong>Closest PBO H2O ↔ Dryad LFMC Pair</strong>
                      <br />
                      <code>pbo_h2o:ctdm</code> ↔ <code>bitter_canyon_castaic</code>
                      <br />
                      PostGIS geography distance: <strong>1,869.96 m</strong> (1.87 km)
                      <br />
                      <em>Exceeds default 1,000 m strict threshold; exploratory 2 km only.</em>
                    </Popup>
                  </Polyline>
                )}

                <Focus point={focus}/>
                {points.map(p=>
                  <CircleMarker key={keyOf(p)} center={[p.lat,p.lon]}
                    radius={p===selected?11:p.layer==='pbo'||p.layer==='dryad'?8:6}
                    pathOptions={{color:p===selected?'#142f32':'white',fillColor:colors[p.layer],weight:p===selected?3:1.5,fillOpacity:0.92}}
                    eventHandlers={{click:()=>select(p)}}>
                    <Popup maxHeight={260} minWidth={205}><PointDetails point={p}/></Popup>
                  </CircleMarker>)}
              </MapContainer>
            </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
