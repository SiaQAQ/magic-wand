import { clamp, type Action } from '../core/types'

export const BPM = 96
export const BEAT = 60 / BPM
export const BARS = 24
export const BEATS = BARS * 3
export const DURATION = BEATS * BEAT
export const WINDOW = 0.165
export type Expression = 0 | 1 | 2 | 5
export type Phase = 'waiting' | 'lift' | 'waltz' | 'bow'

// All public timings below use the audio timeline. Geometry and the score
// share this one performance, including when a display frame is skipped.
export class FirstAct {
  phase: Phase = 'waiting'
  run = 0
  now = 0
  elapsed = 0
  start = -Infinity
  liftAt = -Infinity
  entry = Infinity
  lastHit = -Infinity
  lastFlick = -Infinity
  lastMiss = -Infinity
  lastPerfect = -Infinity
  hits = 0
  missed = 0
  private cue = Infinity
  private answered = false

  get running() { return this.phase === 'lift' || this.phase === 'waltz' }
  get beats() { return Math.min(BEATS, this.elapsed / BEAT) }
  get pulse() { return this.phase === 'waiting' ? this.now / BEAT : (this.now - this.start) / BEAT }
  get bar() { return this.phase === 'waiting' ? 0 : Math.min(BARS, Math.floor(this.beats / 3) + 1) }
  get expression(): Expression {
    if (this.phase === 'waiting') return 0
    if (this.phase === 'bow') return 5
    return this.now - this.lastMiss < 0.66 && this.lastMiss > this.lastHit ? 2 : 1
  }
  get nextCue() { return this.cue }
  get raised() {
    if (!Number.isFinite(this.liftAt)) return 0
    const u = clamp((this.now - this.liftAt) / 0.82)
    const v = clamp((this.now - this.start - DURATION + 0.62) / 1.75)
    return u*u*(3 - 2*u) * (1 - v*v*(3-2*v))
  }
  get spring() { return Math.sin(Math.PI * clamp((this.now - this.lastHit) / 0.12)) }
  get flash() { return clamp(1 - (this.now - this.lastHit) / 0.12) }
  get pulseStrength() {
    const beat = this.pulse
    const fall = Math.exp(-5.4 * (beat - Math.floor(beat)))
    return fall * (Math.floor(beat) % 3 === 0 ? 1 : 0.55)
  }

  update(time: number, events: Action[], calibrating = false) {
    this.now = time
    if (events.includes('replay')) {
      const run = this.run
      Object.assign(this, new FirstAct(), { run, now: time })
      return
    }
    if (this.phase === 'waiting' && events.includes('swirl')) {
      this.run++
      this.start = this.lastHit = time
      this.phase = 'lift'
    }
    if (!this.running) return
    this.elapsed = clamp(time - this.start, 0, DURATION)
    if (this.elapsed >= DURATION) {
      this.phase = 'bow'
      this.cue = Infinity
      return
    }
    if (events.includes('lift') && this.phase === 'lift') {
      this.phase = 'waltz'
      this.liftAt = this.lastHit = time
      this.entry = Math.floor(this.beats) + 1
      // The first golden invitation arrives after both dancers have risen.
      this.cue = Math.ceil((this.entry + 1) / 3) * 3
    }
    if (this.phase !== 'waltz') return
    while (this.cue < BEATS - 1 && this.elapsed > this.cue * BEAT + WINDOW) {
      if (!this.answered && !calibrating) {
        this.lastMiss = this.start + this.cue * BEAT + WINDOW
        this.missed++
      }
      this.answered = false
      this.cue += 3
    }
    if (events.includes('lift')) this.lastHit = time
    if (events.includes('flick')) {
      const beat = Math.round(this.beats)
      this.lastFlick = time
      if (beat >= this.entry && beat < BEATS && Math.abs(beat * BEAT - this.elapsed) <= WINDOW &&
          this.lastPerfect !== beat) {
        this.lastPerfect = beat
        this.lastHit = time
        if (beat === this.cue || beat === this.cue - 1) this.answered = true
        this.hits++
      } else if (beat >= this.entry && beat !== this.lastPerfect) {
        this.lastMiss = time
      }
    }
  }
}
