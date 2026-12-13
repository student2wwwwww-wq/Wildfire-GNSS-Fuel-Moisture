// Original schematic terrain. All positions are local illustration coordinates.
const roads = [
  'M-20 365 Q90 321 165 345 T330 370 C475 330 392 211 510 232 S642 340 827 242',
  'M165 345 C200 310 82 230 155 167 S290 201 380 111 S509 100 641 145 Q730 170 840 57',
  'M380 111 C300 174 421 210 315 255 S305 352 330 370 Q355 433 486 510',
  'M641 145 Q575 192 652 292 T612 515',
]
export default function Terrain(){
  return <svg className="land" viewBox="0 0 800 500" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M0 50V0H50" fill="none" stroke="#314c39" opacity=".15"/></pattern>
      <g id="pine"><path d="M0 0v-8" stroke="#426952" strokeWidth="2"/><path d="M-6 -3L0 -19L6 -3Z" fill="#47775c"/><path d="M0 -19L6 -3H0" fill="#2c5546"/></g>
      <g id="range"><path d="M-39 0L-14 -32L-6 -24L8 -52L42 0" fill="#739380"/><path d="M8 -52L42 0H5L12 -12L4 -21Z" fill="#426551"/><path d="M-6 -24L8 -52L23 -29L10 -35L6 -28L2 -33Z" fill="#f9f5e3"/></g>
    </defs>
    <rect width="800" height="500" fill="#e8e5c9"/>
    <path d="M0 0H800V180Q670 154 560 190T290 170T0 275Z M800 300Q692 258 501 362T385 500H800Z" fill="#bad2a7"/>
    {[[40,70],[270,15],[550,-35],[780,75],[485,466],[795,414]].map(([x,y])=>
      <g key={x} transform={'translate('+x+' '+y+') rotate(-23)'}>
        {Array.from({length:16},(_,i)=><path key={i} transform={'scale('+(1.26-i*.071)+')'} d="M-163 0Q-190 -66 -56 -99T123 -65Q240 -22 130 32T-21 84Q-120 110 -163 0Z" stroke="#5c8668" strokeWidth=".8" fill="#719e77" fillOpacity=".07" strokeOpacity=".52"/>)}
      </g>)}
    <path d="M-5 305Q60 325 74 374T165 417 Q231 397 249 451 T388 505H-5Z" fill="#8ccad0" stroke="#61a8b2" strokeWidth="4"/>
    <path d="M-10 342Q37 341 53 389T144 439Q215 427 230 473T316 511M-10 360Q22 356 38 403T121 457Q195 445 212 490" fill="none" stroke="#c9e8df" strokeWidth="2"/>
    <path d="M540 -10 Q478 71 504 100T473 163Q416 177 458 261T304 334Q231 327 189 421" stroke="#79b7bf" strokeWidth="7" fill="none"/>
    <rect width="800" height="500" fill="url(#grid)"/>
    {[[56,105],[105,98],[258,69],[540,80],[732,88],[548,433],[751,408]].map(([x,y])=><use key={x} href="#range" x={x} y={y}/>)}
    {[[62,207],[230,111],[265,303],[565,167],[495,370],[715,227],[745,451],[396,74],[87,282],[382,405]].map(([x,y])=>
      <g key={x}>{Array.from({length:17},(_,i)=><use key={i} href="#pine" transform={'translate('+(x+Math.sin(i*39)*36)+' '+(y+i*2)+') scale('+(0.48+i%4*.14)+')'}/>)}</g>)}
    {roads.map(d=><g key={d} fill="none"><path d={d} stroke="#b5aa8c" strokeWidth="9"/><path d={d} stroke="#fffbee" strokeWidth="6"/></g>)}
    <g fill="#456655" fontSize="12" fontWeight="700" letterSpacing="3"><text x="304" y="44">SANTA YNEZ</text><text x="437" y="474">FOOTHILLS</text><text x="40" y="481" fill="#316d80">PACIFIC</text></g>
  </svg>
}
