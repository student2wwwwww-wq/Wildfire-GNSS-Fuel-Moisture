import { NavLink } from 'react-router-dom'
import { ExternalLink, Flame, MapPin, Radio, Satellite, ShieldCheck } from 'lucide-react'

export default function Project() {
  return (
    <div className="mission" style={{ maxWidth: 960, paddingBottom: 36 }}>
      <div className="brief">
        <div>
          <div className="eyebrow">
            <span /> WILDFIRE PREVENTION AFTER THE HEADLINES · BLIND SPOT HACKATHON 2026
          </div>
          <h1>
            Every Car Can Help<span>.</span>
          </h1>
          <p>
            What if every parked car could help prevent the next wildfire? Between headline fire
            events, continuous vegetation moisture monitoring across chaparral foothills remains
            sparse and labor-intensive.
          </p>
        </div>
      </div>

      <div className="dispatch" style={{ maxWidth: 960, gap: 18 }}>
        <section>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={20} color="#FF703D" /> Why This Matters
          </h2>
          <p style={{ marginTop: 6 }}>
            <strong>After the headlines.</strong> Active wildfires dominate media attention while
            they burn, yet the underlying monitoring blind spot persists all year. Oven-dry Live
            Fuel Moisture Content (LFMC) sampling is accurate but destructive, manual, and
            geographically sparse. Millions of vehicles spend hours parked outdoors near wildland
            interfaces. <strong>Firewatch GNSS</strong> explores whether an opt-in network of
            compatible vehicle GNSS receivers could supplement fixed stations and help field crews
            prioritize vegetation sampling trips.
          </p>
        </section>

        <section>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Satellite size={20} color="#123B32" /> What Is Real vs. Simulated
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 10,
              marginTop: 10,
            }}
          >
            <div style={{ background: '#e0f2fe', padding: 11, borderRadius: 10, fontSize: 13 }}>
              <strong style={{ color: '#075985' }}>REAL HISTORICAL DATA</strong>
              <div style={{ marginTop: 4 }}>
                42,458 daily EarthScope PBO H2O NMRI records (13 stations), 9,657 Dryad field LFMC
                samples (33 sites), 545 CAL FIRE incidents, and 138 NASA FIRMS VIIRS hotspots.
              </div>
            </div>
            <div style={{ background: '#fce7f3', padding: 11, borderRadius: 10, fontSize: 13 }}>
              <strong style={{ color: '#9d174d' }}>SIMULATED DATA</strong>
              <div style={{ marginTop: 4 }}>
                The interactive Santa Barbara parking game, synthetic environmental ground-truth
                fields, 15-second vehicle epochs, and 5/10/20-minute MLP reconstruction benchmarks.
              </div>
            </div>
            <div style={{ background: '#fef3c7', padding: 11, borderRadius: 10, fontSize: 13 }}>
              <strong style={{ color: '#92400e' }}>PLANNED HARDWARE</strong>
              <div style={{ marginTop: 4 }}>
                Dual Unicore UM980 receivers with 43×50 mm RHCP helical antennas on Raspberry Pi 4B,
                open-sky calibration (b0), empty-frame bias b_frame(az, el), and future opt-in OEM
                RAW_OBSERVABLES access.
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Radio size={20} color="#123B32" /> Prior Research vs. Hackathon Implementation
          </h2>
          <p style={{ marginTop: 6 }}>
            <strong>Prior research concept:</strong> The scientific research question, dual-receiver
            UM980 GNSS Transmissometry attenuation formulation (A_corrected = A_raw − b0 −
            b_frame(az, el)), and 5/10/20-minute short-window crowdsourcing reconstruction concept
            originate from the researcher&apos;s prior chaparral fuel-moisture investigation.
          </p>
          <p style={{ marginTop: 6 }}>
            <strong>Built during Blind Spot Hackathon 2026:</strong> Starting from the initial
            repository baseline (<code>70cbd47</code>), the complete FastAPI + PostGIS backend,
            Alembic schema, 62 automated backend tests, live public-archive verification imports,
            interactive <em>Firewatch: The Parking Network</em> multi-vehicle simulation engine,
            2.5D topographic Santa Barbara map, offline PWA, and public GitHub Pages deployment
            were built and verified in this repository.
          </p>
        </section>

        <section>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={20} color="#123B32" /> AI Assistance Disclosure & Project Limitations
          </h2>
          <p style={{ marginTop: 6 }}>
            <strong>AI tools used:</strong> ChatGPT / Codex, Gemini, and Antigravity assisted with
            backend engineering, scientific test verification, interactive game systems, SVG
            cartography, PWA packaging, and documentation under the human researcher&apos;s
            direction and review.
          </p>
          <p style={{ marginTop: 6 }}>
            <strong>Scientific limitations:</strong> This platform makes <strong>no</strong>{' '}
            wildfire ignition or spread predictions and does not claim a validated real-world
            conversion from vehicle GNSS attenuation to LFMC. Historical wildfire feeds supply
            context only. Standard iOS Safari and Geolocation APIs do not expose automotive raw
            GNSS carrier/C/N0 observables; the mobile/iOS shell operates strictly as an interactive
            simulation and research visualization platform.
          </p>
        </section>

        <section>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MapPin size={20} color="#123B32" /> Open Source Repository
          </h2>
          <p style={{ marginTop: 6 }}>
            Inspect full commit history, scientific methodology, PostGIS tests, and iOS/PWA build
            guides on GitHub:
          </p>
          <div style={{ marginTop: 8 }}>
            <a
              href="https://github.com/student2wwwwww-wq/Wildfire-GNSS-Fuel-Moisture"
              target="_blank"
              rel="noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 700,
                color: '#123B32',
              }}
            >
              github.com/student2wwwwww-wq/Wildfire-GNSS-Fuel-Moisture <ExternalLink size={14} />
            </a>
          </div>
        </section>

        <div className="bridge" style={{ margin: '6px 0 0' }}>
          <NavLink to="/">← Play Firewatch: The Parking Network</NavLink>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <NavLink to="/map">Real Monitoring Map</NavLink>
            <NavLink to="/analysis">NMRI–LFMC Evidence</NavLink>
            <NavLink to="/crowdsourcing">MLP Simulation Lab</NavLink>
          </div>
        </div>
      </div>
    </div>
  )
}
