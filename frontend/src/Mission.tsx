import {useState} from 'react'
import {Link} from 'react-router-dom'
import {ArrowRight, Check, Flag, RotateCcw, Undo2, Satellite, Navigation, MapPin} from 'lucide-react'
import Terrain from './Terrain'

const sites = [
  ['Oak Pass',19,33], ['North Ridge',48,22], ['Pine Bend',80,29],
  ['West Creek',23,69], ['Canyon Road',64,54],
] as const
const fleet = ['Atlas SUV','Ember EV','Scout Van']
const paint = ['#f76b38','#328ec0','#e4b634']
type Stop={site:number;car:number;minutes:number}
function Vehicle({id}:{id:number}){
  const roof = [15,21,10][id]
  return <svg width="68" height="36" viewBox="0 0 90 44" aria-hidden="true">
    <ellipse cx="45" cy="37" rx="40" ry="4" fill="#102d3522"/>
    <path fill={paint[id]} stroke="#20373c" strokeWidth="2" d={'M6 32V17L'+roof+' 7H53L69 19L82 22L85 32Z'}/>
    <path d={'M'+(roof+2)+' 10H51L63 19H13Z'} fill="#233d45"/><path stroke={paint[id]} strokeWidth="3" d="M35 9V20"/>
    <path d="M76 25h6" stroke="white" strokeWidth="3"/>
    {[21,68].map(x=><g key={x}><circle cx={x} cy="32" r="8" fill="#162b33"/><circle cx={x} cy="32" r="4" fill="#ccd6d2"/></g>)}
  </svg>
}

export default function Mission(){
  const [car,setCar]=useState(0)
  const [time,setTime]=useState(5)
  const [site,setSite]=useState(1)
  const [moves,setMoves]=useState<Stop[]>([])
  const [targets,setTargets]=useState([1,4])
  const totals=sites.map((_,i)=>moves.reduce((n,m)=>n+(m.site===i?m.minutes:0),0))
  const left=30-totals.reduce((a,b)=>a+b,0)
  const covered=totals.filter(Boolean).length
  const flags=targets.filter(i=>totals[i]>=10)
  const won=flags.length===2
  const done=won||!left
  const last=moves.at(-1)
  // Game-only trace in relative units. One synthetic sample per 15 seconds.
  const trace=last ? Array.from({length:totals[last.site]*4},(_,i)=>
    27 + 5*Math.sin(i*1.6+last.site) + 3*Math.cos(i*2.7)
    - (targets.includes(last.site)&&i>=6?16:0)) : []
  function status(i:number){
    if(!totals[i])return 'Unobserved'
    if(!targets.includes(i))return 'Stable signal'
    return totals[i]<10?'Signal shift · revisit':'Field check'
  }
  function reset(){
    const a=Math.floor(Math.random()*5)
    setTargets([a,(a+1+Math.floor(Math.random()*4))%5])
    setMoves([]);setTime(5);setSite(1);setCar(0)
  }
  return <div className="mission">
    <div className="brief">
      <div><div className="eyebrow"><span/> SIMULATION　/　SOUTHERN CALIFORNIA</div>
      <h1>Find the blind spots<span>.</span></h1>
      <p>Park GPS-equipped cars to find two unusual signals in 30 parking minutes. Help wildfire crews prioritize vegetation checks.</p></div>
      <button className="restart" onClick={reset}><RotateCcw size={15}/> New round</button>
    </div>
    <section className="game">
      <div className="board">
        <div className="terrain">
          <Terrain/>
          <span className="map-tag"><Navigation size={14}/> Santa Barbara · Scenario</span>
          {sites.map(([name,x,y],i)=><button key={name} style={{left:x+'%',top:y+'%'}} aria-pressed={site===i}
            className={'spot '+(site===i?'chosen ':'')+(flags.includes(i)?'flagged':totals[i]?'sampled':'')}
            onClick={()=>setSite(i)} title={name+' · '+status(i)}>
              <b>{flags.includes(i)?<Flag size={17}/>:totals[i]?<Check size={18}/>:String.fromCharCode(65+i)}</b>
              <span>{name}{totals[i]?' · '+totals[i]+'m':''}</span>
          </button>)}
          {last&&<div key={moves.length} className="parked" style={{left:sites[last.site][1]+'%',top:sites[last.site][2]+'%'}}><Vehicle id={last.car}/></div>}
          <div className="legend"><i/>Blind spot<i/>Sampled<i/>Field check</div>
        </div>
        <div className="score" aria-live="polite">
          <div>Coverage<strong>{covered*20}%</strong><progress max="5" value={covered}/></div>
          <div>Blind spots<strong>{5-covered} <small>/ 5</small></strong></div>
          <div>Field checks<strong>{flags.length} <small>/ 2</small></strong></div>
          <div>Time left<strong>{left} <small>min</small></strong></div>
        </div>
      </div>
      <div className="dispatch">
        <div className="dispatch-title"><h2>Dispatch a car</h2><button disabled={!moves.length} onClick={()=>{setMoves(moves.slice(0,-1));setTime(5)}}><Undo2 size={15}/> Undo</button></div>
        <h3>01　Choose a vehicle</h3>
        <div className="choices">{fleet.map((v,i)=><button key={v} aria-pressed={car===i} onClick={()=>setCar(i)}><Vehicle id={i}/>{v}</button>)}</div>
        <h3>02　Pick a spot on the map</h3>
        <div className="destination"><MapPin size={18}/><strong>{sites[site][0]}</strong><span>{status(site)}</span></div>
        <h3>03　Parking time</h3>
        <div className="choices">{[5,10,20].map(m=><button key={m} aria-pressed={time===m} disabled={left<m||done} onClick={()=>setTime(m)}>{m} min</button>)}</div>
        <div className="preview"><Satellite size={17}/>{done?'Round complete':(time*4)+' epochs · '+(totals[site]?'Revisit':' +20% coverage')}</div>
        <button className="deploy" onClick={()=>{
          if(done){reset();return}
          setMoves([...moves,{car,site,minutes:time}])
          if(left-time<time)setTime(5)
        }}>{done?'Play again':'Park '+fleet[car]}<ArrowRight size={19}/></button>
        <div className="feedback" role="status">
          {last&&<svg className="trace" viewBox="0 0 260 40" preserveAspectRatio="none" role="img" aria-label={'Simulated relative signal at '+sites[last.site][0]}>
            <path d="M0 27H260" stroke="#92aaa3" strokeDasharray="4 3"/>
            <polyline fill="none" stroke={targets.includes(last.site)?'#c04619':'#0d8361'} strokeWidth="2" points={trace.map((y,i)=>[260*i/(trace.length-1),y].join(',')).join(' ')}/>
          </svg>}
          <strong>{won?'Both sites located!':done?'Time’s up · '+flags.length+' of 2 found':last?sites[last.site][0]+' · '+status(last.site):'How to win'}</strong>
          <div>{done?'Scenario targets: '+targets.map(i=>sites[i][0]).join(' & ')+'.':last?fleet[last.car]+' added '+last.minutes*4+' simulated GNSS epochs. '+(status(last.site).includes('revisit')?'Add 5 min here to flag it.':flags.includes(last.site)?'Send a crew to sample foliage.':'Try another blind spot.'):'Scout for 5 min. If the signal shifts, reach 10 min at that spot to flag a field check.'}</div>
        </div>
      </div>
    </section>
    <div className="bridge"><div><strong>From parked cars to field research</strong><p>Each simulated car samples every 15 seconds. The game assigns two signal shifts per round. Field teams would check foliage moisture before using these signals in a fire model.</p></div><Link to="/analysis">Explore historical evidence <ArrowRight size={16}/></Link></div>
  </div>
}
