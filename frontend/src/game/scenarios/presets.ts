// Deterministic scenarios across Quick Play, Strategy Challenge, and Sandbox modes.

import type { SandboxConfig, ScenarioConfig, ScenarioId } from '../models/types.ts'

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

export const SCENARIOS: Record<ScenarioId, ScenarioConfig> = {
  quick_play_santa_barbara: {
    id: 'quick_play_santa_barbara',
    mode: 'quick_play',
    title: 'Santa Barbara Dry Spell',
    subtitle: 'Quick Play · 60–90s Guided Mission',
    briefing:
      'Southern California is entering a prolonged dry period. Fixed stations leave wide chaparral blind spots. Deploy volunteer vehicles to map uncertainty and dispatch a field verification team.',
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
    fleetArchetypes: [
      'boreal_suv',
      'aurora_sedan',
      'canyon_pickup',
      'drift_ev',
      'evergreen_van', // PVT_ONLY teaching vehicle
    ],
    dynamicEvents: [
      {
        id: 'ev_qp_dry_shift',
        triggerAtSimMin: 32,
        kind: 'sundowner_pocket',
        title: 'Afternoon Sundowner Gusts',
        description:
          'Dry downslope winds lowered simulated chaparral moisture along the central foothills. Fresh observations will capture the shift.',
        epicenter: { x: 625, y: 255 },
        moistureDeltaPct: -11,
      },
    ],
  },

  challenge_drought_shift: {
    id: 'challenge_drought_shift',
    mode: 'strategy_challenge',
    title: 'Prolonged Drought & Shifting Ridge',
    subtitle: 'Strategy Challenge · Limited Budget & Mixed Fleet',
    briefing:
      'Budget is tight and volunteer hardware varies (including PVT_ONLY and UNSUPPORTED cars). Reach 68% coverage, drive uncertainty below 0.54, confirm 2 dry pockets with field teams, and outperform random deployment.',
    seed: 202602,
    budgetCredits: 52,
    timeLimitMin: 120,
    fieldTeamsTotal: 3,
    defaultSpeed: 30,
    objectives: {
      targetCoveragePct: 68,
      maxMeanUncertainty: 0.54,
      minConfirmedAnomalies: 2,
      minVehicleDeployments: 4,
    },
    fleetArchetypes: [
      'boreal_suv',
      'canyon_pickup',
      'aurora_sedan',
      'drift_ev',
      'evergreen_van',
      'foothill_compact', // UNSUPPORTED teaching vehicle
    ],
    dynamicEvents: [
      {
        id: 'ev_ch_drought_1',
        triggerAtSimMin: 28,
        kind: 'drought_wave',
        title: 'Multi-Day Dry Spell Intensifies',
        description:
          'Simulated regional vegetation moisture dropped across upland chaparral. Older observations are losing freshness.',
        moistureDeltaPct: -6.5,
      },
      {
        id: 'ev_ch_sundowner_2',
        triggerAtSimMin: 62,
        kind: 'sundowner_pocket',
        title: 'Northeast Basin Drying Anomaly',
        description:
          'Rapid drying emerged near Mono Creek Basin. High-clearance vehicles are needed to verify backcountry conditions.',
        epicenter: { x: 772, y: 146 },
        moistureDeltaPct: -15,
      },
    ],
  },

  challenge_station_outage: {
    id: 'challenge_station_outage',
    mode: 'strategy_challenge',
    title: 'Station Outage Emergency',
    subtitle: 'Strategy Challenge · Fixed Station Telemetry Loss',
    briefing:
      'Santa Ynez fixed station SYNZ is experiencing intermittent power loss. Compensate for the expanding western blind spot with strategic volunteer deployments before dispatching field crews.',
    seed: 202603,
    budgetCredits: 56,
    timeLimitMin: 115,
    fieldTeamsTotal: 3,
    defaultSpeed: 30,
    objectives: {
      targetCoveragePct: 65,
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
    stationOutages: { st_synez: 22 },
    dynamicEvents: [
      {
        id: 'ev_outage_synez',
        triggerAtSimMin: 22,
        kind: 'station_outage',
        title: 'Fixed Station SYNZ Offline',
        description:
          'Telemetry lost at Santa Ynez Valley fixed station. Uncertainty is expanding across the northwest corridor — reroute volunteer vehicles to fill the gap.',
        targetStationId: 'st_synez',
      },
      {
        id: 'ev_outage_west_dry',
        triggerAtSimMin: 52,
        kind: 'sundowner_pocket',
        title: 'West Ridge Moisture Drop',
        description:
          'Dry afternoon conditions intensified near Refugio and Gaviota trailheads.',
        epicenter: { x: 175, y: 255 },
        moistureDeltaPct: -13,
      },
    ],
  },

  sandbox_custom: {
    id: 'sandbox_custom',
    mode: 'sandbox',
    title: 'Regional Network Sandbox',
    subtitle: 'Sandbox · Custom Seed, Fleet & Noise Laboratory',
    briefing:
      'Experiment freely with fleet size, 5/10/20-minute observation windows, receiver quality, signal noise, satellite availability, and deterministic random seeds.',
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
  },
}

export const SCENARIO_LIST: ScenarioConfig[] = [
  SCENARIOS.quick_play_santa_barbara,
  SCENARIOS.challenge_drought_shift,
  SCENARIOS.challenge_station_outage,
  SCENARIOS.sandbox_custom,
]
