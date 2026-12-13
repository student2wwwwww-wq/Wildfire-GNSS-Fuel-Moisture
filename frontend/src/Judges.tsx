import { useState } from 'react'
import { HashRouter, NavLink, Routes, Route } from 'react-router-dom'
import { Flame, Car, BarChart3, Satellite } from 'lucide-react'
import Mission from './Mission'

// Rounded aggregate results only. See docs/mvp_acceptance.md for the frozen run.
const results = [
  ['Overall', 245, 0.664], ['Winter', 54, 0.305], ['Spring', 69, 0.520],
  ['Summer', 63, 0.385], ['Autumn', 59, 0.201], ['Monthly anomalies', 245, 0.351],
] as const

function Evidence() {
  const [wide, setWide] = useState(false)
  return <div className="mission">
    <div className="brief"><div><div className="eyebrow">HISTORICAL STUDY · SOUTHERN CALIFORNIA</div>
      <h1>Do satellite reflections track fuel moisture?</h1>
      <p>We paired daily GNSS reflection measurements (NMRI) at station ctdm with field measurements of live fuel moisture (LFMC) in Chamise at Bitter Canyon. The sites are 1.87 km apart. Try both matching rules.</p></div></div>
    <section className="dispatch" style={{maxWidth:850}}>
      <div className="choices" style={{gridTemplateColumns:'1fr 1fr'}}>
        <button aria-pressed={!wide} onClick={()=>setWide(false)}>Strict · 1 km</button>
        <button aria-pressed={wide} onClick={()=>setWide(true)}>Exploratory · 2 km</button>
      </div>
      <h3>Published demo snapshot · ±24 hours</h3>
      {wide ? <div>
        <h2>245 matched days · Pearson r = 0.664</h2>
        <p>Last match: September 21, 2017. This comparison allows missing footprint and uncertainty metadata.</p>
        {results.map(([label,n,r])=><div key={label} style={{display:'grid',gridTemplateColumns:'minmax(105px, 32%) 1fr 50px',alignItems:'center',gap:10,marginTop:16,fontSize:14}}>
          <span>{label} ({n})</span><div style={{background:'#edf5ed'}}><div style={{height:14,width:r*100+'%',background:'#187460'}}/></div><strong>{r.toFixed(3)}</strong>
        </div>)}
        <div className="feedback">After removing calendar-month averages, correlation falls to 0.351. Seasonal changes may explain part of the association. Testing parked cars requires separate field measurements.</div>
      </div> : <div><h2>0 matched days</h2><p>The closest field site falls outside the radius. Try the 2 km comparison to explore how the screening rules affect the result.</p></div>}
      <div className="mt-4">Sources · <a href="https://www.unavco.org/data/gps-gnss/derived-products/pbo-h2o/documentation/documentation.html">PBO H2O</a> · <a href="https://doi.org/10.5061/dryad.rjdfn2zkw">Dryad LFMC</a></div>
    </section></div>
}

function Project(){
  return <div className="mission"><div className="brief"><div>
    <div className="eyebrow">WILDFIRE PREVENTION AFTER THE HEADLINES</div>
    <h1>After the headlines.</h1>
    <p>Between fires, crews still need to decide where to collect vegetation samples. Could parked cars help prioritize those trips?</p>
    </div></div>
    <div className="dispatch" style={{maxWidth:850}}>
      <h2>What we built</h2>
      <p>The mission models parking coverage. Our local FastAPI and PostGIS research platform compares historical measurements and tests signal processing on synthetic captures.</p>
      <h3>Historical evidence</h3><p>42,458 daily NMRI records from 13 fixed stations and 9,657 field samples from 33 sites underpin the regional archive. The Evidence tab shows one station and species.</p>
      <h3>Next field experiment · planned</h3><p>Two UM980 receivers will observe the same satellites in open sky and under vegetation. A Raspberry Pi will log paired signal strengths every 15 seconds. Hardware calibration and field samples will test whether signal differences track moisture.</p>
      <h3>Vehicle participation</h3><p>Only opted-in receivers exposing satellite measurements could contribute signals. The game uses fictional vehicles and locations. No driver data is collected by the game.</p>
      <div className="bridge"><NavLink to="/">Play the mission</NavLink><NavLink to="/analysis">View results</NavLink></div>
    </div></div>
}

export default function Judges(){
  return <HashRouter><div className="app-shell"><div className="main-area">
    <header className="field-nav">
      <NavLink className="field-logo" to="/"><Flame size={27} fill="#ff713d" color="#ff713d"/>Firewatch <small>GNSS</small></NavLink>
      <nav><NavLink to="/" end><Car/>Mission</NavLink><NavLink to="/analysis"><BarChart3/>Evidence</NavLink><NavLink to="/project"><Satellite/>Project</NavLink></nav>
    </header>
    <main className="content-scroll"><Routes><Route path="/analysis" element={<Evidence/>}/><Route path="/project" element={<Project/>}/><Route path="*" element={<Mission/>}/></Routes></main>
  </div></div></HashRouter>
}
