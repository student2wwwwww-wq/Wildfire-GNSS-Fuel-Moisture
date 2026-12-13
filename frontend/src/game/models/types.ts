// Core domain models for Firewatch: The Parking Network
// All simulation values are explicitly separated from real historical archives.

export type CapabilityClass = 'RAW_OBSERVABLES' | 'PVT_ONLY' | 'UNSUPPORTED'

export type VehicleStatus =
  | 'available'
  | 'traveling'
  | 'parked'
  | 'sampling'
  | 'completed'

export type ParkingDurationMin = 5 | 10 | 20

export type SimulationSpeed = 0 | 1 | 5 | 30 | 60 | 180

export type GameMode = 'campaign' | 'us_explorer' | 'sandbox'

export type LandformArchetype =
  | 'coastal_chaparral'
  | 'alpine_conifer_basin'
  | 'rocky_front_range'
  | 'river_gorge_cascades'
  | 'sky_island_desert'
  | 'appalachian_piedmont'

export type VehicleSpecialtyId =
  | 'freshness_coverage'
  | 'moisture_precision'
  | 'canyon_satellites'
  | 'uncertainty_efficiency'
  | 'route_logistics'
  | 'locked_oem'

export type ScenarioId =
  | 'level_1_santa_barbara'
  | 'level_2_sierra_tahoe'
  | 'level_3_front_range'
  | 'level_4_columbia_gorge'
  | 'level_5_sky_islands'
  | 'custom_us_region'
  | 'sandbox_custom'
  // Legacy aliases preserved for backward compatibility
  | 'quick_play_santa_barbara'
  | 'challenge_drought_shift'
  | 'challenge_station_outage'

export type MapLayerId =
  | 'terrain'
  | 'coverage'
  | 'moisture'
  | 'uncertainty'
  | 'freshness'
  | 'satellites'
  | 'stations'
  | 'vehicle_contribution'
  | 'field_priority'
  | 'fire_context'

export type LandCoverType =
  | 'ocean'
  | 'water_reservoir'
  | 'coastal_urban'
  | 'valley_grass'
  | 'chaparral'
  | 'dense_forest'
  | 'ridge_rock'

export type QcRejectReason =
  | 'LOW_ELEVATION_GEOMETRY'
  | 'NO_REFERENCE_MATCH'
  | 'SIGNAL_NOISE_OUTLIER'
  | 'MULTIPATH_OCCLUSION'
  | 'CAPABILITY_PVT_ONLY'
  | 'CAPABILITY_UNSUPPORTED'

export type VehicleArchetypeId =
  | 'aurora_sedan'
  | 'boreal_suv'
  | 'canyon_pickup'
  | 'drift_ev'
  | 'evergreen_van'
  | 'foothill_compact'

export interface Vec2 {
  x: number
  y: number
}

export interface GeoCoord {
  lat: number
  lon: number
}

export interface VehicleSpec {
  archetype: VehicleArchetypeId
  name: string
  code: string // A..F
  tagline: string
  bodyColor: string
  accentColor: string
  capability: CapabilityClass
  // Distinct scientific data-support specialty (simulation assumption)
  specialty: VehicleSpecialtyId
  specialtyLabel: string
  specialtyBonusSummary: string
  dataAffinities: {
    coverage: number // 0..100
    moisture: number // 0..100
    satellites: number // 0..100
    uncertainty: number // 0..100
  }
  coverageReachMultiplier: number
  freshnessHalfLifeMultiplier: number
  moistureSnrMultiplier: number
  canyonMultipathResistance: number // 0..1 (lower = fewer multipath/elevation rejections)
  minElevationMaskDeg: number
  uncertaintyGainMultiplier: number
  // Explicitly simulation assumptions (never claimed as real OEM capabilities)
  simulatedReceiverQuality: number // 0..1
  simulatedNoiseDb: number // 1-sigma epoch noise in dB
  simulatedAntennaConfig: string
  simulatedAvailability: number // 0..1 fraction of epochs with clear lock
  volunteerAvailabilityLabel: string
  travelSpeedUnitsPerMin: number // map world units per simulated minute
  deploymentCost: number // virtual budget credits
  maxDurations: ParkingDurationMin[]
  canAccessRoughTrailhead: boolean
  capabilityNote: string
}

export interface RoadNode {
  id: string
  name: string
  subtitle: string
  kind:
    | 'depot'
    | 'trailhead'
    | 'parking_lot'
    | 'residential'
    | 'highway_overlook'
    | 'coastal_lot'
    | 'closed_road'
  x: number // 0..1000 world space
  y: number // 0..640 world space
  lat: number
  lon: number
  elevationM: number
  canopyDensity: number // 0..1
  horizonClearance: number // 0..1 (higher = better satellite visibility)
  roughAccess: boolean
  closed: boolean
  closedReason?: string
  cellCol: number
  cellRow: number
}

export interface RoadEdge {
  from: string
  to: string
  roadClass: 'highway' | 'arterial' | 'canyon' | 'trail_road'
  distanceUnits: number
}

export interface FixedStation {
  id: string
  code: string
  name: string
  x: number
  y: number
  lat: number
  lon: number
  elevationM: number
  radiusUnits: number
  online: boolean
  outageAtSimMin?: number
  statusLabel: string
}

export interface WildfireContextZone {
  id: string
  name: string
  year: number
  acres: number
  points: Vec2[]
  note: string
}

export interface EpochSample {
  epochIndex: number
  simMinute: number
  satellitesVisible: number
  elevationDeg: number
  azimuthDeg: number
  cnoReferenceDbHz: number
  cnoTestDbHz: number
  aRawDb: number
  b0Db: number
  bFrameDb: number
  aCorrectedDb: number
  valid: boolean
  rejectReason?: QcRejectReason
}

export interface ObservationSession {
  id: string
  vehicleId: string
  vehicleName: string
  capability: CapabilityClass
  nodeId: string
  nodeName: string
  durationMin: ParkingDurationMin
  startedAtSimMin: number
  completedAtSimMin: number | null
  attemptedEpochs: number
  validEpochs: number
  rejectedEpochs: number
  rejectBreakdown: Partial<Record<QcRejectReason, number>>
  meanACorrectedDb: number | null
  meanARawDb: number | null
  meanB0Db: number
  meanBFrameDb: number
  meanSatellites: number
  specialtyBonusNote?: string
  samples: EpochSample[]
  // Measured network impact of this session (computed, never hardcoded)
  impact: SessionImpact | null
}

export interface SessionImpact {
  newAreaKm2: number
  newlyObservedCells: number
  validEpochs: number
  attemptedEpochs: number
  coverageBeforePct: number
  coverageAfterPct: number
  uncertaintyBefore: number
  uncertaintyAfter: number
  reconstructionRmseBefore: number | null
  reconstructionRmseAfter: number | null
  prioritySitesRecommended: number
  repeatVisitDiminishingFactor: number
  summaryLines: string[]
}

export interface VehicleState {
  id: string
  spec: VehicleSpec
  status: VehicleStatus
  x: number
  y: number
  headingDeg: number
  currentNodeId: string
  targetNodeId: string | null
  routeNodes: string[]
  routeSegmentIndex: number
  routeProgress: number // 0..1 along current edge
  selectedDuration: ParkingDurationMin
  travelRemainingMin: number
  samplingElapsedMin: number
  activeSession: ObservationSession | null
  history: ObservationSession[]
  totalValidEpochs: number
  totalAttemptedEpochs: number
  totalNewAreaKm2: number
  deploymentsCount: number
  lastStatusNote: string
}

export interface EnvironmentCell {
  col: number
  row: number
  index: number
  x: number // center world x
  y: number // center world y
  lat: number
  lon: number
  areaKm2: number
  landCover: LandCoverType
  monitorable: boolean // false for ocean / reservoir
  elevationM: number
  // Hidden synthetic ground truth (revealed on field inspection or mission end)
  initialTrueMoisturePct: number
  dryingRatePctPerMin: number
  trueMoisturePct: number
  trueAnomalyScore: number // 0..1 where >0.62 represents a genuine dry stress pocket
  trueSignalShiftDb: number // scenario assumption linking synthetic canopy water to attenuation shift
  // Player-visible reconstructed fields
  estimatedMoisturePct: number | null // null when unobserved!
  uncertainty: number // 0..1 (1.0 = completely unknown)
  freshness: number // 0..1 (decays over sim time)
  observed: boolean
  observedByStation: boolean
  observedByVehicle: boolean
  vehicleContribution: number // 0..1 fraction of uncertainty reduction from vehicles
  validEpochCount: number
  lastObservedSimMin: number | null
  satelliteVisibility: number // 0..1 current sky view
  priorityScore: number // 0..1 field-team inspection value
  fireContextWeight: number // 0..1 historical fire context only
  inspected: boolean
  inspectionConfirmedAnomaly: boolean | null
}

export interface FieldInspectionRecord {
  id: string
  teamIndex: number
  cellIndex: number
  nodeName: string
  x: number
  y: number
  dispatchedAtSimMin: number
  estimatedMoistureBefore: number | null
  uncertaintyBefore: number
  trueMoisturePct: number
  confirmedDryAnomaly: boolean
  informationGain: number
  summary: string
}

export interface DynamicEvent {
  id: string
  triggerAtSimMin: number
  triggered: boolean
  kind: 'drought_wave' | 'sundowner_pocket' | 'station_outage' | 'volunteer_surge'
  title: string
  description: string
  targetStationId?: string
  epicenter?: Vec2
  moistureDeltaPct?: number
}

export interface NetworkMetrics {
  monitorableCells: number
  observedCells: number
  coveragePct: number
  monitoredAreaKm2: number
  totalMonitorableAreaKm2: number
  meanUncertainty: number
  meanFreshness: number
  spatialRedundancy: number // 0..1
  validEpochsTotal: number
  attemptedEpochsTotal: number
  observationEfficiency: number // 0..1
  reconstructionRmse: number | null // synthetic estimated vs hidden truth on observed cells
  fullFieldRmse: number // synthetic estimated (with neutral prior on unobserved) vs truth
  priorityCellsCount: number
  trueAnomaliesTotal: number
  trueAnomaliesConfirmed: number
  falsePositivesInspected: number
  vehicleCoverageGainPct: number
  meanDiurnalDriftPct: number
  staleObservedCells: number
  activeSynergyLinks: number
  outageRelayActive: boolean
}

export interface ScoreBreakdown {
  coverageScore: number // 0..100
  uncertaintyReductionScore: number // 0..100
  observationEfficiencyScore: number // 0..100
  fieldSamplingScore: number // 0..100
  freshnessScore: number // 0..100
  redundancyBalanceScore: number // 0..100
  reconstructionAccuracyScore: number // 0..100
  totalScore: number // 0..100 weighted composite
  rating: 'S' | 'A' | 'B' | 'C' | 'Incomplete'
}

export type AchievementId =
  | 'first_observation'
  | 'blind_spot_discovered'
  | 'network_builder'
  | 'efficient_sampling'
  | 'complete_regional_survey'
  | 'precision_planner'
  | 'synergy_architect'
  | 'directive_commander'

export type TechUpgradeId =
  | 'dual_band_firmware'
  | 'extended_stipend'
  | 'sky_calibration_map'
  | 'mobile_oven_kit'

export interface TechUpgradeSpec {
  id: TechUpgradeId
  title: string
  shortLabel: string
  costGp: number
  summary: string
  scienceNote: string
}

export type ConstellationPhase = 'zenith_cluster' | 'nominal_pass' | 'canyon_occlusion'

export interface ConstellationWindow {
  phase: ConstellationPhase
  label: string
  shortLabel: string
  pdop: number
  elevationOffsetDeg: number
  snrMultiplier: number
  minutesRemaining: number
  nextPhaseLabel: string
  tacticalNote: string
}

export interface SynergyLink {
  id: string
  kind: 'cross_calibration' | 'outage_relay'
  fromNodeId: string
  toNodeId: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  bonusPct: number
  label: string
}

export interface TacticalDirective {
  id: string
  title: string
  detail: string
  rewardGp: number
  met: boolean
  progressLabel: string
}

export interface AchievementDef {
  id: AchievementId
  title: string
  description: string
}

export interface BaselineBenchmarkRow {
  strategy: 'fixed_only' | 'random_fleet' | 'player_network'
  label: string
  coveragePct: number
  meanUncertainty: number
  reconstructionRmse: number
  anomaliesDetected: number
  validEpochs: number
  totalScore: number
}

export interface BaselineComparison {
  seed: number
  budgetUsed: number
  simDurationMin: number
  rows: BaselineBenchmarkRow[]
  playerBeatsRandom: boolean
  summary: string
}

export interface SandboxConfig {
  seed: number
  vehicleCount: number
  defaultDuration: ParkingDurationMin
  receiverQualityScale: number // 0.6..1.2
  vegetationPattern: 'chaparral_gradient' | 'coastal_dry_pockets' | 'ridge_stress'
  noiseScale: number // 0.4..2.0
  satelliteAvailabilityScale: number // 0.6..1.15
  budgetCredits: number
  fieldTeams: number
  timeLimitMin: number
}

export interface MissionObjectives {
  targetCoveragePct: number
  maxMeanUncertainty: number
  minConfirmedAnomalies: number
  minVehicleDeployments: number
}

export interface RegionTheme {
  landTop: string
  landMid: string
  landLow: string
  contourFill: string
  contourStroke: string
  peakLight: string
  peakDark: string
  peakSnow: string
  waterMain: string
  waterDeep: string
  treePrimary: string
  treeShadow: string
  shrubPrimary: string
  labelColor: string
}

export interface RegionContourBand {
  elevationM: number
  paths: string[]
}

export interface GeneratedRegionMetadata {
  name: string
  stateCode: string
  landform: LandformArchetype
  landformLabel: string
  centerLat: number
  centerLon: number
  minLat: number
  maxLat: number
  minLon: number
  maxLon: number
  seed: number
  algorithmSummary: string
  elevationRangeM: [number, number]
  climateNote: string
  theme: RegionTheme
  waterPolygons: string[]
  riverPaths: string[]
  peakMarkers: Array<{ x: number; y: number; scale: number; elevationM: number }>
  floraClusters: Array<{ x: number; y: number; kind: 'pine' | 'chaparral'; scale: number }>
  buildingBlocks: Array<{ x1: number; y1: number; x2: number; y2: number }>
  regionLabels: Array<{ x: number; y: number; text: string; light?: boolean }>
  waterLabel?: { x: number; y: number; text: string }
  elevationField: number[] // coarse 40x26 elevation lookup for fast rendering & validation
  landCoverField: LandCoverType[] // 40x26 lookup
  fieldCols: number
  fieldRows: number
}

export interface ScenarioNarrative {
  chapterLabel: string
  dispatchCaller: string
  headlineGap: string
  operationalOrder: string
  scienceFocus: string
  debriefWin: string
  debriefLoss: string
}

export interface MetricsPoint {
  simMinute: number
  coveragePct: number
  meanUncertainty: number
  validEpochs: number
}

export interface LiveHotspotProjection {
  id: string
  source: 'firms' | 'calfire'
  lat: number
  lon: number
  x: number
  y: number
  time: string
  frp?: number
  brightTi4?: number
  confidence?: string
  daynight?: string
  label?: string
}

export interface LiveHotspotCluster {
  id: string
  lat: number
  lon: number
  count: number
  maxFrp: number
  latestTime: string
  regionLabel: string
  stateCode: string
}

export interface ScenarioConfig {
  id: ScenarioId
  levelNumber?: number // 1..5 for campaign levels
  mode: GameMode
  title: string
  subtitle: string
  regionName: string
  stateCode: string
  landform: LandformArchetype
  centerLat: number
  centerLon: number
  briefing: string
  recommendedSpecialtyTip?: string
  narrative?: ScenarioNarrative
  seed: number
  budgetCredits: number
  timeLimitMin: number
  fieldTeamsTotal: number
  defaultSpeed: SimulationSpeed
  objectives: MissionObjectives
  fleetArchetypes: VehicleArchetypeId[]
  dynamicEvents: Omit<DynamicEvent, 'triggered'>[]
  stationOutages?: Record<string, number>
  sandbox?: SandboxConfig
}

export interface DropValidation {
  valid: boolean
  nodeId: string | null
  reason: string
  landCover: LandCoverType
  estimatedNewAreaKm2: number
  estimatedNewCells: number
  estimatedValidEpochs: number
  estimatedAttemptedEpochs: number
  costCredits: number
  diminishingReturnPct: number
  constellationNote?: string
  synergyPreview?: string
}

export interface ActivityFeedItem {
  id: string
  simMinute: number
  tone: 'info' | 'success' | 'warning' | 'alert'
  title: string
  detail: string
}

export interface UndoSnapshot {
  vehicles: VehicleState[]
  budgetRemaining: number
  simMinute: number
  roundNumber: number
  fieldTeamsRemaining: number
  inspections: FieldInspectionRecord[]
  sessionsHistory: ObservationSession[]
  metricsHistory: MetricsPoint[]
  dynamicEventsTriggered: string[]
  stationsOnline: Record<string, boolean>
  cellsSnapshot: Array<{
    trueMoisturePct: number
    trueAnomalyScore: number
    trueSignalShiftDb: number
    observed: boolean
    observedByVehicle: boolean
    validEpochCount: number
    lastObservedSimMin: number | null
    inspected: boolean
    inspectionConfirmedAnomaly: boolean | null
  }>
}

export interface GameState {
  scenario: ScenarioConfig
  region: GeneratedRegionMetadata
  seed: number
  simMinute: number
  timeLimitMin: number
  speed: SimulationSpeed
  paused: boolean
  phase: 'active' | 'won' | 'lost'
  endReason: string | null
  budgetTotal: number
  budgetRemaining: number
  fieldTeamsTotal: number
  fieldTeamsRemaining: number
  cells: EnvironmentCell[]
  gridCols: number
  gridRows: number
  nodes: RoadNode[]
  edges: RoadEdge[]
  stations: FixedStation[]
  fireZones: WildfireContextZone[]
  vehicles: VehicleState[]
  selectedVehicleId: string | null
  selectedNodeId: string | null
  inspectedCellIndex: number | null
  sessionsHistory: ObservationSession[]
  inspections: FieldInspectionRecord[]
  dynamicEvents: DynamicEvent[]
  initialMetrics: NetworkMetrics
  metrics: NetworkMetrics
  metricsHistory: MetricsPoint[]
  activeUpgrades: TechUpgradeId[]
  constellation: ConstellationWindow
  synergyLinks: SynergyLink[]
  directives: TacticalDirective[]
  score: ScoreBreakdown
  unlockedAchievements: AchievementId[]
  baselineComparison: BaselineComparison | null
  lastImpact: SessionImpact | null
  feed: ActivityFeedItem[]
  onboardingStep: number // 0..5 contextual guidance
  undoStack: UndoSnapshot[]
  sandboxConfig: SandboxConfig
}
