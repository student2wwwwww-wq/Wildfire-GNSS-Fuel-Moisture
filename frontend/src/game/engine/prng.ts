// Deterministic PRNG and smooth spatially correlated 2D field generators.
// Ensures reproducible seeds across runs and fair baseline comparisons.

export class SeededRng {
  private state: number

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9
  }

  /** Uniform float in [0, 1) using Mulberry32. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }

  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1))
  }

  /** Approximate standard normal via Box-Muller transform. */
  gaussian(mean = 0, std = 1): number {
    const u1 = Math.max(1e-7, this.next())
    const u2 = this.next()
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
    return mean + z * std
  }

  /** Deterministic hash-based 2D value noise in [0, 1]. */
  static hash2d(ix: number, iy: number, seed: number): number {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)
    h = (h ^ (h >>> 13)) >>> 0
    h = Math.imul(h, 1274126177) >>> 0
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t)
}

/** Smooth 2D value noise in [0, 1] at continuous coordinates (x, y). */
export function valueNoise2d(x: number, y: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = smoothstep(x - ix)
  const fy = smoothstep(y - iy)
  const v00 = SeededRng.hash2d(ix, iy, seed)
  const v10 = SeededRng.hash2d(ix + 1, iy, seed)
  const v01 = SeededRng.hash2d(ix, iy + 1, seed)
  const v11 = SeededRng.hash2d(ix + 1, iy + 1, seed)
  const a = v00 + (v10 - v00) * fx
  const b = v01 + (v11 - v01) * fx
  return a + (b - a) * fy
}

/** Multi-octave fractal Brownian motion in [0, 1] for spatially correlated fields. */
export function fbm2d(x: number, y: number, seed: number, octaves = 3): number {
  let sum = 0
  let amp = 0.55
  let freq = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2d(x * freq, y * freq, seed + i * 97)
    norm += amp
    amp *= 0.5
    freq *= 2.05
  }
  return sum / norm
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}
