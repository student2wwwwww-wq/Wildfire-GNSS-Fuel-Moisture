import { NavLink } from "react-router-dom"

export default function Project(){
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
