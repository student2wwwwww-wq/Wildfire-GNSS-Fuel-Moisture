// Local progress persistence using IndexedDB with localStorage fallback.
// Stores unlocked achievements, best scenario scores/ratings, and sandbox preferences.
// No account registration or remote backend required.

import type { AchievementId, SandboxConfig, ScenarioId, ScoreBreakdown } from '../models/types.ts'

export interface ScenarioProgressRecord {
  scenarioId: ScenarioId
  bestScore: number
  bestRating: ScoreBreakdown['rating']
  bestCoveragePct: number
  wins: number
  attempts: number
  updatedAt: string
}

export interface PlayerProgress {
  achievements: AchievementId[]
  scenarios: Partial<Record<ScenarioId, ScenarioProgressRecord>>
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

export function mergeScenarioResult(
  current: PlayerProgress,
  scenarioId: ScenarioId,
  score: ScoreBreakdown,
  coveragePct: number,
  won: boolean,
  achievements: AchievementId[],
): PlayerProgress {
  const prev = current.scenarios[scenarioId]
  const bestRating =
    prev && RATING_RANK[prev.bestRating] > RATING_RANK[score.rating]
      ? prev.bestRating
      : score.rating
  const nextRec: ScenarioProgressRecord = {
    scenarioId,
    bestScore: Math.max(prev?.bestScore ?? 0, score.totalScore),
    bestRating,
    bestCoveragePct: Math.max(prev?.bestCoveragePct ?? 0, coveragePct),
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
