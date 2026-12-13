// Local progress persistence using IndexedDB with localStorage fallback.
// Stores unlocked achievements, best scenario scores/ratings, and sandbox preferences.
// No account registration or remote backend required.

import type {
  AchievementId,
  SandboxConfig,
  ScenarioId,
  ScoreBreakdown,
  TechUpgradeId,
} from '../models/types.ts'
import { TECH_UPGRADE_MAP } from '../engine/techCatalog.ts'

export interface ScenarioProgressRecord {
  scenarioId: ScenarioId
  bestScore: number
  bestRating: ScoreBreakdown['rating']
  bestCoveragePct: number
  bestDirectivesMet?: number
  bestGrantPoints?: number
  wins: number
  attempts: number
  updatedAt: string
}

export interface PlayerProgress {
  achievements: AchievementId[]
  scenarios: Partial<Record<ScenarioId, ScenarioProgressRecord>>
  unlockedUpgrades?: TechUpgradeId[]
  disabledUpgrades?: TechUpgradeId[]
  lastSandboxConfig?: SandboxConfig
}

const DB_NAME = 'firewatch_gnss_progress'
const STORE_NAME = 'profile'
const PROFILE_KEY = 'local_player_v1'
const LS_FALLBACK_KEY = 'firewatch_gnss_progress_v1'

const EMPTY_PROGRESS: PlayerProgress = {
  achievements: [],
  scenarios: {},
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function loadPlayerProgress(): Promise<PlayerProgress> {
  const db = await openDb()
  if (db) {
    try {
      const record = await new Promise<PlayerProgress | undefined>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const req = tx.objectStore(STORE_NAME).get(PROFILE_KEY)
        req.onsuccess = () => resolve(req.result as PlayerProgress | undefined)
        req.onerror = () => resolve(undefined)
      })
      if (record) return record
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY)
    if (raw) return JSON.parse(raw) as PlayerProgress
  } catch {
    // ignore storage errors
  }
  return { ...EMPTY_PROGRESS, scenarios: {} }
}

export async function savePlayerProgress(progress: PlayerProgress): Promise<void> {
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(progress))
  } catch {
    // ignore
  }
  const db = await openDb()
  if (!db) return
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(progress, PROFILE_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {
    // ignore
  }
}

const RATING_RANK: Record<ScoreBreakdown['rating'], number> = {
  Incomplete: 0,
  C: 1,
  B: 2,
  A: 3,
  S: 4,
}

export function computeScenarioGrantPoints(
  won: boolean,
  rating: ScoreBreakdown['rating'],
  beatsRandom: boolean,
  directivesMetCount: number,
  isSandbox: boolean,
): number {
  if (isSandbox) {
    // Sandbox awards up to 2 exploratory stipend points when beating random baseline
    return (beatsRandom ? 1 : 0) + (directivesMetCount >= 2 ? 1 : 0)
  }
  if (!won) {
    // Partial field-data stipend if at least 1 directive + C/B rating achieved
    return directivesMetCount >= 2 ? 1 : 0
  }
  let gp = 2 // Base win stipend
  if (rating === 'S' || rating === 'A') gp += 1
  if (beatsRandom) gp += 1
  gp += Math.min(3, Math.max(0, directivesMetCount))
  return gp
}

export function getGrantPoolSummary(progress: PlayerProgress): {
  totalEarnedGp: number
  spentGp: number
  availableGp: number
  unlockedUpgrades: TechUpgradeId[]
  activeUpgrades: TechUpgradeId[]
} {
  let totalEarnedGp = 0
  for (const rec of Object.values(progress.scenarios)) {
    if (!rec) continue
    if (typeof rec.bestGrantPoints === 'number') {
      totalEarnedGp += rec.bestGrantPoints
    } else if (rec.wins > 0) {
      // Backward-compatible credit for wins earned prior to Phase 5 upgrade
      totalEarnedGp += 2 + (rec.bestRating === 'S' || rec.bestRating === 'A' ? 1 : 0)
    }
  }
  const unlockedUpgrades = progress.unlockedUpgrades ?? []
  const disabledSet = new Set(progress.disabledUpgrades ?? [])
  const spentGp = unlockedUpgrades.reduce((acc, id) => acc + (TECH_UPGRADE_MAP[id]?.costGp ?? 0), 0)
  const availableGp = Math.max(0, totalEarnedGp - spentGp)
  const activeUpgrades = unlockedUpgrades.filter((id) => !disabledSet.has(id))
  return { totalEarnedGp, spentGp, availableGp, unlockedUpgrades, activeUpgrades }
}

export function unlockTechUpgrade(progress: PlayerProgress, upgradeId: TechUpgradeId): PlayerProgress {
  const spec = TECH_UPGRADE_MAP[upgradeId]
  if (!spec) return progress
  const { availableGp, unlockedUpgrades } = getGrantPoolSummary(progress)
  if (unlockedUpgrades.includes(upgradeId) || availableGp < spec.costGp) return progress
  return {
    ...progress,
    unlockedUpgrades: [...unlockedUpgrades, upgradeId],
    disabledUpgrades: (progress.disabledUpgrades ?? []).filter((id) => id !== upgradeId),
  }
}

export function toggleTechUpgrade(progress: PlayerProgress, upgradeId: TechUpgradeId): PlayerProgress {
  const unlocked = progress.unlockedUpgrades ?? []
  if (!unlocked.includes(upgradeId)) return progress
  const disabled = new Set(progress.disabledUpgrades ?? [])
  if (disabled.has(upgradeId)) disabled.delete(upgradeId)
  else disabled.add(upgradeId)
  return {
    ...progress,
    disabledUpgrades: Array.from(disabled),
  }
}

export function resetTechUpgrades(progress: PlayerProgress): PlayerProgress {
  return {
    ...progress,
    unlockedUpgrades: [],
    disabledUpgrades: [],
  }
}

export function mergeScenarioResult(
  current: PlayerProgress,
  scenarioId: ScenarioId,
  score: ScoreBreakdown,
  coveragePct: number,
  won: boolean,
  achievements: AchievementId[],
  options?: {
    beatsRandom?: boolean
    directivesMetCount?: number
    isSandbox?: boolean
  },
): PlayerProgress {
  const prev = current.scenarios[scenarioId]
  const bestRating =
    prev && RATING_RANK[prev.bestRating] > RATING_RANK[score.rating]
      ? prev.bestRating
      : score.rating
  const directivesMet = options?.directivesMetCount ?? 0
  const runGp = computeScenarioGrantPoints(
    won,
    score.rating,
    Boolean(options?.beatsRandom),
    directivesMet,
    Boolean(options?.isSandbox),
  )
  const prevGp =
    typeof prev?.bestGrantPoints === 'number'
      ? prev.bestGrantPoints
      : prev && prev.wins > 0
        ? 2 + (prev.bestRating === 'S' || prev.bestRating === 'A' ? 1 : 0)
        : 0

  const nextRec: ScenarioProgressRecord = {
    scenarioId,
    bestScore: Math.max(prev?.bestScore ?? 0, score.totalScore),
    bestRating,
    bestCoveragePct: Math.max(prev?.bestCoveragePct ?? 0, coveragePct),
    bestDirectivesMet: Math.max(prev?.bestDirectivesMet ?? 0, directivesMet),
    bestGrantPoints: Math.max(prevGp, runGp),
    wins: (prev?.wins ?? 0) + (won ? 1 : 0),
    attempts: (prev?.attempts ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  }

  return {
    ...current,
    achievements: Array.from(new Set([...current.achievements, ...achievements])),
    scenarios: {
      ...current.scenarios,
      [scenarioId]: nextRec,
    },
  }
}
