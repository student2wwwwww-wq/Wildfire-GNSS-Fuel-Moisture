// 5 Curated U.S. Landform Campaign Levels + Custom U.S. Map Explorer + Sandbox Lab.

import type { SandboxConfig, ScenarioConfig, ScenarioId } from '../models/types.ts'
import { classifyUsCoordinate, coordinateToSeed } from '../engine/RegionGenerator.ts'

export const DEFAULT_SANDBOX_CONFIG: SandboxConfig = {
  seed: 202604,
  vehicleCount: 6,
  defaultDuration: 10,
  receiverQualityScale: 1.0,
  vegetationPattern: 'chaparral_gradient',
  noiseScale: 1.0,
  satelliteAvailabilityScale: 1.0,
  budgetCredits: 80,
  fieldTeams: 4,
  timeLimitMin: 180,
}

const LEVEL_1: ScenarioConfig = {
  id: 'level_1_santa_barbara',
  levelNumber: 1,
  mode: 'campaign',
  title: 'Level 1 · Santa Barbara Chaparral',
  subtitle: 'California Coastal Mountains · Quick Start',
  regionName: 'Santa Barbara Foothills',
  stateCode: 'CA',
  landform: 'coastal_chaparral',
  centerLat: 34.48,
  centerLon: -119.82,
  briefing:
    'Coastal chaparral ridges above Santa Barbara are entering a dry spell. Deploy volunteer vehicles into unmonitored foothill lots and verify one dry chaparral pocket.',
  recommendedSpecialtyTip: 'Aurora Sedan sweeps coastal corridors fast; Drift EV slashes uncertainty per credit.',
  narrative: {
    chapterLabel: 'Chapter 1 of 5 · Coastal Interface',
    dispatchCaller: 'Santa Barbara WUI Field Coordinator',
    headlineGap:
      'After the headlines fade, coastal marine moisture hides steep drying on south-facing chaparral ridges just 8 km inland — where fixed GNSS-IR stations do not reach.',
    operationalOrder:
      'Deploy RAW_OBSERVABLES volunteers into foothill blind spots to lift coverage above 58%, reduce uncertainty σ ≤ 0.64, and guide 1 field crew to verify a dry pocket.',
    scienceFocus: 'Blind-spot detection, 15s dual-receiver calibration, and unknown-vs-dry distinction.',
    debriefWin:
      'Coastal foothill blind spots mapped and verified. Next dispatch: dense high-alpine conifer canopy in the Sierra Nevada Basin, where heavy foliage multipath tests receiver SNR.',
    debriefLoss:
      'Coastal ridges stayed partially unobserved before the window closed. Spread Aurora Sedan and Drift EV into unmonitored foothill overlooks first, then dispatch field verification.',
  },
  seed: 202601,
  budgetCredits: 48,
  timeLimitMin: 95,
  fieldTeamsTotal: 2,
  defaultSpeed: 60,
  objectives: {
    targetCoveragePct: 58,
    maxMeanUncertainty: 0.64,
    minConfirmedAnomalies: 1,
    minVehicleDeployments: 3,
  },
  fleetArchetypes: ['boreal_suv', 'aurora_sedan', 'canyon_pickup', 'drift_ev', 'evergreen_van'],
  dynamicEvents: [
    {
      id: 'ev_l1_sundowner',
      triggerAtSimMin: 32,
      kind: 'sundowner_pocket',
      title: 'Afternoon Sundowner Gusts',
      description: 'Downslope drying shifted moisture along central chaparral canyons. Fresh epochs capture the drop.',
      epicenter: { x: 625, y: 255 },
      moistureDeltaPct: -11,
    },
  ],
}

const LEVEL_2: ScenarioConfig = {
  id: 'level_2_sierra_tahoe',
  levelNumber: 2,
  mode: 'campaign',
  title: 'Level 2 · Sierra Nevada Basin',
  subtitle: 'Lake Tahoe Conifer Timber · Canopy Precision',
  regionName: 'Sierra Nevada Conifer Basin',
  stateCode: 'CA',
  landform: 'alpine_conifer_basin',
  centerLat: 39.09,
  centerLon: -120.04,
  briefing:
    'Dense high-alpine pine canopy around the Sierra lake basin attenuates GNSS signals and creates heavy multipath noise. Balance 4×4 moisture specialists against fast lake-rim scouts.',
  recommendedSpecialtyTip: 'Boreal SUV (1.45× canopy SNR) excels under dense Sierra conifers.',
  narrative: {
    chapterLabel: 'Chapter 2 of 5 · Alpine Conifer Canopy',
    dispatchCaller: 'Sierra Basin Timber Moisture Lead',
    headlineGap:
      'Around high-elevation conifer lakes, dense pine crowns reflect L-band signals and degrade low-grade receivers — leaving upper timber slopes unmonitored between manual oven-dry trips.',
    operationalOrder:
      'Send Boreal SUV (1.45× canopy SNR) onto wooded 4×4 ridge trailheads while paved commuters ring the shoreline. Confirm 2 dry timber pockets before the high-altitude dry spell intensifies.',
    scienceFocus: 'Canopy signal attenuation SNR, multipath QC screening, and 4×4 trailhead routing.',
    debriefWin:
      'High-alpine conifer slopes reconstructed despite canopy multipath. Next dispatch: Colorado Front Range canyons, where granite walls occlude low-angle satellites and a fixed station fails.',
    debriefLoss:
      'Canopy multipath and tight timing left alpine blind spots open. Prioritize Boreal SUV on dense forest trailheads and 10-minute windows for stronger √(valid epochs) precision.',
  },
  seed: 391202,
  budgetCredits: 54,
  timeLimitMin: 115,
  fieldTeamsTotal: 3,
  defaultSpeed: 30,
  objectives: {
    targetCoveragePct: 62,
    maxMeanUncertainty: 0.58,
    minConfirmedAnomalies: 2,
    minVehicleDeployments: 4,
  },
  fleetArchetypes: [
    'boreal_suv',
    'canyon_pickup',
    'aurora_sedan',
    'drift_ev',
    'evergreen_van',
    'foothill_compact',
  ],
  dynamicEvents: [
    {
      id: 'ev_l2_drought',
      triggerAtSimMin: 30,
      kind: 'drought_wave',
      title: 'High-Altitude Dry Spell',
      description: 'Warm, dry ridge winds lowered simulated needle moisture across upper granite slopes.',
      moistureDeltaPct: -6.5,
    },
  ],
}

const LEVEL_3: ScenarioConfig = {
  id: 'level_3_front_range',
  levelNumber: 3,
  mode: 'campaign',
  title: 'Level 3 · Front Range Canyons',
  subtitle: 'Colorado Rockies · Satellite Occlusion & Outage',
  regionName: 'Front Range Granite Canyons',
  stateCode: 'CO',
  landform: 'rocky_front_range',
  centerLat: 40.02,
  centerLon: -105.45,
  briefing:
    'Steep granite walls above Boulder block low-elevation GPS satellites while the high-divide fixed station faces telemetry failure. Deploy canyon-capable receivers to maintain sky-view.',
  recommendedSpecialtyTip: 'Canyon Pickup tracks down to 10° elevation & resists 65% of canyon multipath loss.',
  narrative: {
    chapterLabel: 'Chapter 3 of 5 · Canyon Occlusion & Outage',
    dispatchCaller: 'Front Range Telemetry Operations',
    headlineGap:
      'When a fixed high-divide GNSS reference station drops offline in steep Rocky Mountain canyons, entire western drainages turn dark unless mobile receivers bridge the gap.',
    operationalOrder:
      'Prepare for the T+24m station outage in the western canyons. Position Canyon Pickup (10° elevation mask, 65% multipath resistance) in steep granite corridors and confirm 2 dry zones.',
    scienceFocus: 'Low-elevation satellite skyplot masking, station-outage resilience, and dynamic redeployment.',
    debriefWin:
      'Mobile volunteers bridged the fixed-station outage under steep granite walls. Next dispatch: the Columbia River Gorge, where one volcanic crest separates wet firs from arid steppe.',
    debriefLoss:
      'The High Divide station outage widened uncertainty across western canyons. Keep reserve budget to redeploy Canyon Pickup and Drift EV right after T+24m.',
  },
  seed: 401053,
  budgetCredits: 56,
  timeLimitMin: 120,
  fieldTeamsTotal: 3,
  defaultSpeed: 30,
  objectives: {
    targetCoveragePct: 64,
    maxMeanUncertainty: 0.56,
    minConfirmedAnomalies: 2,
    minVehicleDeployments: 4,
  },
  fleetArchetypes: [
    'canyon_pickup',
    'boreal_suv',
    'drift_ev',
    'aurora_sedan',
    'evergreen_van',
    'foothill_compact',
  ],
  stationOutages: { st_synez: 24 },
  dynamicEvents: [
    {
      id: 'ev_l3_outage',
      triggerAtSimMin: 24,
      kind: 'station_outage',
      title: 'High Divide Station Offline',
      description: 'Fixed station telemetry dropped in the western canyons. Reroute volunteer trucks to cover the gap.',
      targetStationId: 'st_synez',
    },
    {
      id: 'ev_l3_chinook',
      triggerAtSimMin: 56,
      kind: 'sundowner_pocket',
      title: 'Chinook Downslope Drying',
      description: 'Warm Chinook gusts dried ponderosa stands along the central granite gorge.',
      epicenter: { x: 440, y: 270 },
      moistureDeltaPct: -13,
    },
  ],
}

const LEVEL_4: ScenarioConfig = {
  id: 'level_4_columbia_gorge',
  levelNumber: 4,
  mode: 'campaign',
  title: 'Level 4 · Columbia River Gorge',
  subtitle: 'Oregon / Washington · Extreme Rain Shadow',
  regionName: 'Columbia River Gorge',
  stateCode: 'OR',
  landform: 'river_gorge_cascades',
  centerLat: 45.71,
  centerLon: -121.52,
  briefing:
    'The Cascade Crest splits lush western Douglas fir forests from arid eastern sagebrush across one river gorge. Track the sharp west-to-east moisture gradient and confirm east-slope anomalies.',
  recommendedSpecialtyTip: 'Pair Aurora Sedan (long freshness on east highway) with Boreal SUV on west slopes.',
  narrative: {
    chapterLabel: 'Chapter 4 of 5 · Extreme Rain Shadow',
    dispatchCaller: 'Columbia Gorge Transect Coordinator',
    headlineGap:
      'Within 35 kilometers along the Cascade rain shadow, vegetation shifts from soaked coastal firs to cured eastern grasslands — causing fixed valley stations to misrepresent ridge gradients.',
    operationalOrder:
      'Capture both sides of the gorge gradient before the T+36m east-wind drying corridor hits. Pair Aurora Sedan’s long temporal freshness with Boreal SUV on forested ridges.',
    scienceFocus: 'Sharp spatial moisture gradients, observation freshness decay, and cross-biome sampling.',
    debriefWin:
      'Rain-shadow moisture transect captured and ground-truthed. Final chapter: Arizona’s Mogollon Sky Islands — sparse desert roads, wide station gaps, and a lean credit budget.',
    debriefLoss:
      'Rapid east-gorge drying outpaced stale observations. Refresh eastern overlook sites after T+36m and send field teams only to high-confidence dry clusters.',
  },
  seed: 451214,
  budgetCredits: 58,
  timeLimitMin: 120,
  fieldTeamsTotal: 3,
  defaultSpeed: 30,
  objectives: {
    targetCoveragePct: 66,
    maxMeanUncertainty: 0.55,
    minConfirmedAnomalies: 2,
    minVehicleDeployments: 4,
  },
  fleetArchetypes: [
    'aurora_sedan',
    'boreal_suv',
    'canyon_pickup',
    'drift_ev',
    'evergreen_van',
    'foothill_compact',
  ],
  dynamicEvents: [
    {
      id: 'ev_l4_eastwind',
      triggerAtSimMin: 36,
      kind: 'sundowner_pocket',
      title: 'East Gorge Drying Corridor',
      description: 'Dry eastern basin air pushed down the river canyon, intensifying eastern rain-shadow stress.',
      epicenter: { x: 760, y: 245 },
      moistureDeltaPct: -14,
    },
  ],
}

const LEVEL_5: ScenarioConfig = {
  id: 'level_5_sky_islands',
  levelNumber: 5,
  mode: 'campaign',
  title: 'Level 5 · Mogollon Sky Islands',
  subtitle: 'Arizona Arid Basin · Master Challenge',
  regionName: 'Mogollon Rim & Sky Islands',
  stateCode: 'AZ',
  landform: 'sky_island_desert',
  centerLat: 34.33,
  centerLon: -111.08,
  briefing:
    'Isolated ponderosa pine Sky Islands rise above arid Arizona desert basins with sparse roads and wide station gaps. Stretch a tight budget to reach 68% coverage and beat random volunteering.',
  recommendedSpecialtyTip: 'Drift EV gives peak Δσ per credit; Canyon Pickup reaches elevated rim mesas.',
  narrative: {
    chapterLabel: 'Chapter 5 of 5 · Master Sky Islands Survey',
    dispatchCaller: 'Mogollon Rim Interagency Liaison',
    headlineGap:
      'Elevated pine Sky Islands sit isolated above desert valleys with scarce fixed stations and long highway links — the ultimate test of whether directed volunteer parking beats random chance.',
    operationalOrder:
      'Reach 68% coverage and mean σ ≤ 0.53 on a strict 52-credit budget during a pre-monsoon heat dome. Maximize Δσ per credit with Drift EV and reach high mesas with 4×4 trucks.',
    scienceFocus: 'Budget-constrained experimental design, diminishing repeat returns, and beating random fleets.',
    debriefWin:
      'Campaign complete across all five U.S. wildfire monitoring regimes! Explore any real U.S. coordinate or live NASA FIRMS hotspot corridor on the U.S. Map, or inspect real PBO H2O / Dryad evidence.',
    debriefLoss:
      'Sparse roads and budget constraints left mesa gaps unverified. Avoid stacking repeat visits on one lot; stretch Drift EV across wide blind spots and save 4×4 credits for rim mesas.',
  },
  seed: 341115,
  budgetCredits: 52,
  timeLimitMin: 125,
  fieldTeamsTotal: 3,
  defaultSpeed: 30,
  objectives: {
    targetCoveragePct: 68,
    maxMeanUncertainty: 0.53,
    minConfirmedAnomalies: 2,
    minVehicleDeployments: 4,
  },
  fleetArchetypes: [
    'drift_ev',
    'canyon_pickup',
    'boreal_suv',
    'aurora_sedan',
    'evergreen_van',
    'foothill_compact',
  ],
  dynamicEvents: [
    {
      id: 'ev_l5_heatwave',
      triggerAtSimMin: 28,
      kind: 'drought_wave',
      title: 'Pre-Monsoon Heat Dome',
      description: 'Sustained heat lowered simulated moisture across desert scrub and pine mesas.',
      moistureDeltaPct: -7,
    },
    {
      id: 'ev_l5_mesa_dry',
      triggerAtSimMin: 64,
      kind: 'sundowner_pocket',
      title: 'Mogollon Rim Moisture Drop',
      description: 'An acute dry pocket emerged across the northeast ponderosa mesa.',
      epicenter: { x: 675, y: 195 },
      moistureDeltaPct: -14,
    },
  ],
}

export function buildCustomUsScenario(lat: number, lon: number, customTitle?: string): ScenarioConfig {
  const info = classifyUsCoordinate(lat, lon)
  const seed = coordinateToSeed(lat, lon)
  return {
    id: 'custom_us_region',
    mode: 'us_explorer',
    title: customTitle || `${info.name}, ${info.stateCode}`,
    subtitle: `Procedural U.S. Region · ${lat.toFixed(2)}°N, ${Math.abs(lon).toFixed(2)}°W`,
    regionName: info.name,
    stateCode: info.stateCode,
    landform: info.landform,
    centerLat: Number(lat.toFixed(4)),
    centerLon: Number(lon.toFixed(4)),
    briefing: `Procedurally generated from (${lat.toFixed(2)}°N, ${Math.abs(lon).toFixed(2)}°W) using deterministic seed #${seed}. ${info.climateNote}`,
    recommendedSpecialtyTip: 'Match each vehicle’s specialty bars to the local terrain relief and canopy cover.',
    narrative: {
      chapterLabel: `U.S. Explorer · ${info.stateCode} Procedural Sector`,
      dispatchCaller: `${info.stateCode} Regional Monitoring Desk`,
      headlineGap: `Real U.S. coordinate (${lat.toFixed(2)}°N, ${Math.abs(lon).toFixed(2)}°W) paired with a deterministic SIMULATED terrain and synthetic vegetation moisture field (Seed #${seed}).`,
      operationalOrder: `Deploy RAW_OBSERVABLES vehicles into local blind spots, inspect live NASA FIRMS context (if active nearby), and verify 2 synthetic dry anomalies.`,
      scienceFocus: 'Deterministic coordinate-to-terrain synthesis and live satellite context separation.',
      debriefWin: `Survey completed for ${info.name}, ${info.stateCode} (Seed #${seed}). Replay this exact coordinate or pick another U.S. hotspot corridor.`,
      debriefLoss: `Window closed for ${info.name}, ${info.stateCode}. Try spreading Drift EV and Aurora Sedan first before dispatching field crews.`,
    },
    seed,
    budgetCredits: 56,
    timeLimitMin: 115,
    fieldTeamsTotal: 3,
    defaultSpeed: 60,
    objectives: {
      targetCoveragePct: 62,
      maxMeanUncertainty: 0.58,
      minConfirmedAnomalies: 2,
      minVehicleDeployments: 4,
    },
    fleetArchetypes: [
      'boreal_suv',
      'aurora_sedan',
      'canyon_pickup',
      'drift_ev',
      'evergreen_van',
      'foothill_compact',
    ],
    dynamicEvents: [
      {
        id: `ev_us_${seed}`,
        triggerAtSimMin: 38,
        kind: 'drought_wave',
        title: 'Regional Dry Front Passage',
        description: `Simulated drying front crossed ${info.name}. Fresh vehicle observations track changing fuel conditions.`,
        moistureDeltaPct: -6,
      },
    ],
  }
}

const SANDBOX_SCENARIO: ScenarioConfig = {
  id: 'sandbox_custom',
  mode: 'sandbox',
  title: 'Regional Network Sandbox',
  subtitle: 'Sandbox · Custom Seed, Fleet & Noise Laboratory',
  regionName: 'Santa Barbara Foothills',
  stateCode: 'CA',
  landform: 'coastal_chaparral',
  centerLat: 34.48,
  centerLon: -119.82,
  briefing:
    'Experiment freely with fleet size, 5/10/20-minute observation windows, receiver quality, signal noise, satellite availability, and deterministic random seeds.',
  narrative: {
    chapterLabel: 'Open Science Sandbox Laboratory',
    dispatchCaller: 'Firewatch Simulation Lab',
    headlineGap:
      'Controlled parameter-sweep environment for testing how fleet size, 5/10/20-minute dwell windows, receiver noise, and satellite visibility govern network uncertainty σ.',
    operationalOrder:
      'Tune parameters in the Sandbox Lab tab, replay any deterministic seed, and compare directed parking against fixed stations and random fleets.',
    scienceFocus: 'Sensitivity analysis across window length, noise scale, receiver quality, and seed reproducibility.',
    debriefWin:
      'Sandbox sweep recorded. Compare your network metrics against the seeded random fleet baseline or modify noise/window parameters to re-test.',
    debriefLoss:
      'Sandbox session finished. Adjust fleet size or observation window duration in the Sandbox Lab tab to explore trade-offs.',
  },
  seed: DEFAULT_SANDBOX_CONFIG.seed,
  budgetCredits: DEFAULT_SANDBOX_CONFIG.budgetCredits,
  timeLimitMin: DEFAULT_SANDBOX_CONFIG.timeLimitMin,
  fieldTeamsTotal: DEFAULT_SANDBOX_CONFIG.fieldTeams,
  defaultSpeed: 60,
  objectives: {
    targetCoveragePct: 75,
    maxMeanUncertainty: 0.48,
    minConfirmedAnomalies: 2,
    minVehicleDeployments: 4,
  },
  fleetArchetypes: [
    'boreal_suv',
    'canyon_pickup',
    'aurora_sedan',
    'drift_ev',
    'evergreen_van',
    'foothill_compact',
  ],
  dynamicEvents: [],
  sandbox: { ...DEFAULT_SANDBOX_CONFIG },
}

export const CAMPAIGN_LEVELS: ScenarioConfig[] = [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5]

export const SCENARIOS: Record<ScenarioId, ScenarioConfig> = {
  level_1_santa_barbara: LEVEL_1,
  level_2_sierra_tahoe: LEVEL_2,
  level_3_front_range: LEVEL_3,
  level_4_columbia_gorge: LEVEL_4,
  level_5_sky_islands: LEVEL_5,
  custom_us_region: buildCustomUsScenario(44.42, -110.58),
  sandbox_custom: SANDBOX_SCENARIO,
  // Legacy ID aliases preserved seamlessly
  quick_play_santa_barbara: LEVEL_1,
  challenge_drought_shift: LEVEL_5,
  challenge_station_outage: LEVEL_3,
}

export const SCENARIO_LIST: ScenarioConfig[] = [...CAMPAIGN_LEVELS, SANDBOX_SCENARIO]
