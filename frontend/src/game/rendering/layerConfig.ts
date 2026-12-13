// Layer metadata and colorblind-accessible legends for all 10 environmental map layers.

import type { MapLayerId } from '../models/types.ts'

export interface LayerLegendSpec {
  id: MapLayerId
  label: string
  shortLabel: string
  advanced: boolean
  unit: string
  description: string
  stops: Array<{ color: string; label: string }>
}

export const MAP_LAYERS: LayerLegendSpec[] = [
  {
    id: 'coverage',
    label: 'Monitoring Coverage',
    shortLabel: 'Coverage',
    advanced: false,
    unit: 'Monitored vs Blind Spot',
    description: 'Distinguishes observed vegetation cells from unobserved monitoring blind spots.',
    stops: [
      { color: '#1F7A63', label: 'Observed (High Conf.)' },
      { color: '#64B694', label: 'Observed (Moderate)' },
      { color: '#CBD5D0', label: 'Unknown / Blind Spot' },
    ],
  },
  {
    id: 'moisture',
    label: 'Simulated Moisture',
    shortLabel: 'Moisture',
    advanced: false,
    unit: '% (Simulated)',
    description:
      'Reconstructed synthetic vegetation moisture. Unknown areas stay cross-hatched grey and never imply low moisture.',
    stops: [
      { color: '#D97706', label: '≤66% Dry Stress' },
      { color: '#EAB308', label: '76% Drying' },
      { color: '#58A878', label: '94% Moderate' },
      { color: '#1D7484', label: '≥112% Hydrated' },
      { color: '#CBD5D0', label: 'Unknown' },
    ],
  },
  {
    id: 'uncertainty',
    label: 'Observation Uncertainty',
    shortLabel: 'Uncertainty',
    advanced: false,
    unit: 'σ (0.06–1.00)',
    description: 'Posterior spatial uncertainty (1.0 = unmonitored). Deploy vehicles where σ is high.',
    stops: [
      { color: '#15803D', label: '≤0.25 High Confidence' },
      { color: '#479DCC', label: '0.50 Moderate' },
      { color: '#7C6FB0', label: '0.75 Sparse' },
      { color: '#64748B', label: '≥0.88 Unknown' },
    ],
  },
  {
    id: 'field_priority',
    label: 'Priority Field Inspection',
    shortLabel: 'Field Priority',
    advanced: false,
    unit: 'Priority Index (0–1)',
    description: 'Highlights observed dry-signal clusters where a field verification team adds the highest value.',
    stops: [
      { color: '#FF703D', label: 'High Priority Check' },
      { color: '#F5B041', label: 'Watch / Revisit' },
      { color: '#4CAF78', label: 'Field Verified' },
    ],
  },
  {
    id: 'terrain',
    label: 'Clean Topographic Terrain',
    shortLabel: 'Terrain',
    advanced: false,
    unit: 'Elevation & Biomes',
    description: 'Unobstructed 2.5D topographic contours, hillshade relief, roads, and station landmarks.',
    stops: [
      { color: '#96B38B', label: 'Chaparral / Forest' },
      { color: '#E4E1C6', label: 'Foothills / Valley' },
      { color: '#479DCC', label: 'Ocean / Reservoir' },
    ],
  },
  {
    id: 'freshness',
    label: 'Observation Freshness',
    shortLabel: 'Freshness',
    advanced: true,
    unit: 'Recency (0–1)',
    description: 'Tracks how recent local observations are as simulated environmental conditions evolve.',
    stops: [
      { color: '#0EA5E9', label: 'Fresh (<20 min)' },
      { color: '#63B3A8', label: 'Aging (60 min)' },
      { color: '#A3A380', label: 'Stale (>120 min)' },
    ],
  },
  {
    id: 'satellites',
    label: 'GNSS Satellite Availability',
    shortLabel: 'Satellites',
    advanced: true,
    unit: 'Sky-View Index',
    description: 'Time-varying orbital satellite visibility modulated by canyon relief and canopy cover.',
    stops: [
      { color: '#0284C7', label: '≥85% Clear Sky' },
      { color: '#60A5FA', label: '65% Moderate' },
      { color: '#475569', label: '≤45% Occluded Canyon' },
    ],
  },
  {
    id: 'stations',
    label: 'Fixed Observation Stations',
    shortLabel: 'Stations',
    advanced: true,
    unit: 'Fixed GNSS-IR Reach',
    description: 'Shows baseline fixed monitoring stations and telemetry outages.',
    stops: [
      { color: '#2563EB', label: 'Online Fixed Station' },
      { color: '#DC2626', label: 'Offline / Outage' },
    ],
  },
  {
    id: 'vehicle_contribution',
    label: 'Vehicle Contribution',
    shortLabel: 'Car Impact',
    advanced: true,
    unit: '% Precision from Cars',
    description: 'Isolates spatial monitoring value contributed specifically by volunteer vehicles.',
    stops: [
      { color: '#FF703D', label: '≥75% Vehicle Driven' },
      { color: '#F59E0B', label: '40% Hybrid' },
      { color: '#3B82F6', label: 'Fixed Station Only' },
    ],
  },
  {
    id: 'fire_context',
    label: 'Live & Historical Fire Context',
    shortLabel: 'Fire Context',
    advanced: true,
    unit: 'Live FIRMS + Context Zones',
    description:
      'Overlays live NASA FIRMS VIIRS 24h hotspots (when present nearby) and historical fire corridor context only — never an ignition prediction.',
    stops: [
      { color: '#DC2626', label: 'Live FIRMS 24h (Real Context)' },
      { color: '#C2410C', label: 'Historical Context Corridor' },
    ],
  },
]
