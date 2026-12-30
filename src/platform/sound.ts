import { tuning } from '../config'
import type { Result } from '../core/engine'
import { clamp } from '../core/types'

// Procedural, non-musical M1 test cues. The oscillator envelopes and beat
// ticks run on the audio clock even when an XR render callback arrives late.
export class WandSound {
  private ctx?: AudioContext
  private master?: GainNode
  private air?: GainNode
  private filter?: BiquadFilterNode
  private nextBeat = 0
  private beat = 0
  private ready = false
  muted = false
  wandCue = false

  unlock() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      try {
        const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' })
        const master = this.master = ctx.createGain()
        master.gain.value = this.muted ? 0 : tuning.audio.volume
        master.connect(ctx.destination)
        const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
        const a = noise.getChannelData(0)
        for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1
        const src = ctx.createBufferSource()
        src.buffer = noise
        src.loop = true
        const filter = this.filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.Q.value = 2.4
        const air = this.air = ctx.createGain()
        air.gain.value = 0
        src.connect(filter).connect(air).connect(master)
        src.start()
      } catch {
        this.ctx = undefined
        return
      }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined)
  }

  private chime(hz: number, duration: number, amplitude: number, when?: number, bend = 0.985) {
    const ctx = this.ctx
    if (!ctx || !this.master || this.muted || ctx.state !== 'running') return
    const t = when ?? ctx.currentTime
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain()
    oscillator.frequency.setValueAtTime(hz, t)
    oscillator.frequency.exponentialRampToValueAtTime(hz * bend, t + duration * 0.78)
    envelope.gain.setValueAtTime(0.00001, t)
    envelope.gain.exponentialRampToValueAtTime(amplitude, t + 0.004)
    envelope.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    oscillator.connect(envelope).connect(this.master)
    oscillator.start(t)
    oscillator.stop(t + duration + 0.01)
  }

  quiet() {
    if (!this.ctx || !this.air) return
    this.air.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015)
    this.ready = false
  }

  step(out: Result) {
    this.wandCue = false
    const ctx = this.ctx
    if (out.actions.includes('sound')) this.muted = !this.muted
    if (!ctx || !this.master || !this.air || !this.filter || ctx.state !== 'running') return
    const now = ctx.currentTime
    const cfg = tuning.audio
    this.master.gain.setTargetAtTime(this.muted ? 0 : cfg.volume, now, 0.012)
    const speed = out.breakTrail || out.calibration.active || !out.wand ? 0 : out.wand.feedbackSpeed
    const power = clamp((speed - 0.068) * 0.85)
    this.wandCue = !this.muted && cfg.volume > 0 && power > 0.05
    this.filter.frequency.setTargetAtTime(480 + power * 1780, now, 0.03)
    this.air.gain.setTargetAtTime(0.37 * power, now, power > 0.05 ? 0.012 : 0.042)
    if (power < 0.06) this.ready = true
    if (power > 0.21 && this.ready) {
      this.chime(1040 + 85 * power, 0.215, 0.039, now, 1.17)
      this.ready = false
    }
    for (const action of out.actions) {
      switch (action) {
        case 'swirl':
          for (let i = 0; i < 6; i++) this.chime(270 + 63 * (i % 3), 0.145, 0.12, now + 0.075 * i, 1.67)
          break
        case 'lift': this.chime(523, 0.51, 0.105, now, 2.15); break
        case 'flick': this.chime(1312, 0.36, 0.16); this.chime(3170, 0.22, 0.05); break
        case 'slash': this.chime(670, 0.206, 0.135, now, 0.39); break
        case 'hold': this.chime(368, 0.71, 0.11); this.chime(742, 0.6, 0.065); break
        case 'press': this.chime(258, 0.4, 0.13, now, 0.57); break
        case 'raise': this.chime(312, 0.47, 0.1, now, 1.85); break
        case 'calibrated': case 'sound': case 'recenter':
          this.chime(1110, 0.75, 0.115)
          this.chime(2234, 0.43, 0.047)
          break
      }
    }
    if (!cfg.metronome) {
      this.nextBeat = this.beat = 0
    } else {
      if (this.nextBeat < now - 0.09) this.nextBeat = now
      if (this.nextBeat <= now + 0.09) {
        this.chime(this.beat++ % 3 === 0 ? 925 : 618, 0.048, 0.09, Math.max(now, this.nextBeat))
        this.nextBeat += 60 / cfg.bpm
      }
    }
  }
}
