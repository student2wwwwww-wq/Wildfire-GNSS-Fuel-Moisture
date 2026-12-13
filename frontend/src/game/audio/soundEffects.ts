// Optional WebAudio synthesized sound effects (no external audio files, no autoplay music).

export type SoundCue =
  | 'deploy'
  | 'invalid'
  | 'complete'
  | 'field_confirm'
  | 'field_normal'
  | 'alert'
  | 'win'
  | 'click'

class SoundController {
  private ctx: AudioContext | null = null
  private muted: boolean

  constructor() {
    try {
      this.muted = localStorage.getItem('firewatch_muted') === '1'
    } catch {
      this.muted = false
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  setMuted(value: boolean): void {
    this.muted = value
    try {
      localStorage.setItem('firewatch_muted', value ? '1' : '0')
    } catch {
      // ignore storage restrictions
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!this.ctx) {
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private tone(freq: number, startOffset: number, duration: number, gainPeak: number, type: OscillatorType = 'sine'): void {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime + startOffset
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  play(cue: SoundCue): void {
    if (this.muted) return
    switch (cue) {
      case 'click':
        this.tone(520, 0, 0.05, 0.04, 'triangle')
        break
      case 'deploy':
        this.tone(440, 0, 0.09, 0.06, 'triangle')
        this.tone(660, 0.07, 0.12, 0.06, 'sine')
        break
      case 'invalid':
        this.tone(210, 0, 0.11, 0.07, 'sawtooth')
        this.tone(165, 0.09, 0.14, 0.06, 'sawtooth')
        break
      case 'complete':
        this.tone(587.33, 0, 0.1, 0.05, 'sine')
        this.tone(880, 0.09, 0.16, 0.055, 'sine')
        break
      case 'field_confirm':
        this.tone(523.25, 0, 0.1, 0.06, 'triangle')
        this.tone(659.25, 0.08, 0.11, 0.06, 'triangle')
        this.tone(783.99, 0.16, 0.22, 0.065, 'sine')
        break
      case 'field_normal':
        this.tone(392, 0, 0.12, 0.05, 'sine')
        this.tone(349.23, 0.1, 0.14, 0.045, 'sine')
        break
      case 'alert':
        this.tone(330, 0, 0.12, 0.06, 'triangle')
        this.tone(294, 0.13, 0.18, 0.06, 'triangle')
        break
      case 'win':
        this.tone(523.25, 0, 0.12, 0.06, 'triangle')
        this.tone(659.25, 0.1, 0.12, 0.06, 'triangle')
        this.tone(783.99, 0.2, 0.14, 0.065, 'triangle')
        this.tone(1046.5, 0.32, 0.34, 0.07, 'sine')
        break
    }
  }
}

export const soundFx = new SoundController()
