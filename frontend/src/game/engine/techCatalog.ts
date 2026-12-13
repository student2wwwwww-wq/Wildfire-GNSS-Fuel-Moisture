// Campaign Research Grant Points (GP) & Field Tech Upgrade catalog (SIMULATED CAMPAIGN TECH).
// Explicitly modeled as educational simulation upgrades — never represented as live hardware claims.

import type { TechUpgradeId, TechUpgradeSpec } from '../models/types.ts'

export const TECH_UPGRADES: TechUpgradeSpec[] = [
  {
    id: 'dual_band_firmware',
    title: 'L1/L5 Dual-Band Tracking Firmware',
    shortLabel: 'L1/L5 Dual-Band',
    costGp: 3,
    summary: 'Cuts simulated receiver noise by 18% and lowers elevation mask by 2° on RAW_OBSERVABLES cars.',
    scienceNote: 'Dual-frequency L1/L5 tracking mitigates ionospheric dispersion and stabilizes low-elevation C/N0 lock.',
  },
  {
    id: 'extended_stipend',
    title: 'Interagency Volunteer Reserve',
    shortLabel: '+10 cr Reserve',
    costGp: 4,
    summary: 'Adds +10 cr starting mission budget and discounts 20-minute deep-dwell parking by 2 cr.',
    scienceNote: 'Sustained opt-in commuter incentives expand multi-stop spatial sampling capacity.',
  },
  {
    id: 'sky_calibration_map',
    title: 'High-Res b_frame(az, el) Sky Calibration',
    shortLabel: 'b_frame Sky Map',
    costGp: 5,
    summary: 'Boosts per-epoch uncertainty reduction (Δσ) by +18% and reduces canopy multipath rejections by 25%.',
    scienceNote: 'Fine angular empty-frame calibration isolates vegetation water attenuation from structural reflections.',
  },
  {
    id: 'mobile_oven_kit',
    title: 'Rapid Field Oven-Dry Verification Kit',
    shortLabel: '+1 Field Crew',
    costGp: 6,
    summary: 'Adds +1 virtual field verification team and sharpens borderline dry-anomaly priority flagging by +10%.',
    scienceNote: 'Additional ground-truth foliage crews increase empirical verification capacity across blind spots.',
  },
]

export const TECH_UPGRADE_MAP: Record<TechUpgradeId, TechUpgradeSpec> = {
  dual_band_firmware: TECH_UPGRADES[0],
  extended_stipend: TECH_UPGRADES[1],
  sky_calibration_map: TECH_UPGRADES[2],
  mobile_oven_kit: TECH_UPGRADES[3],
}
