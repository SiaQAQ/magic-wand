import { tuning } from '../config'
import type { Result } from '../core/engine'

import { silkNoise, windFilter, windResponse } from './air'
import { Library, Orchestra } from './orchestra'
import { BEAT } from '../act/performance'
import { arpeggio } from '../act/score'

export class WandSound {
  private ctx?: AudioContext
  private samples = new Library()
  private orchestra?: Orchestra
  private epoch?: number
  private timeline = 0
  private lastFrame = 0
  private lastFeedback = 0
  private sampledAt = 0
  private dispatches = 0
  private maxDispatchMs = 0

  preload() { return this.samples.preload() }

  // Bridge the simulation clock only while audio is unavailable. Once the
  // context is running even XR and desktop animations follow its sample time.
  clock(t: number) {
    if (import.meta.env.DEV) this.sampledAt = performance.now()
    const dt = this.lastFrame ? Math.max(0, t - this.lastFrame) : 0
    this.lastFrame = t
    if (this.ctx?.state === 'running') {
      this.epoch ??= this.timeline + dt - this.ctx.currentTime
      this.timeline = this.ctx.currentTime + this.epoch
    } else {
      this.epoch = undefined
      this.timeline += dt
    }
    return this.timeline
  }

  status() {
    return { loaded: [...this.samples.buffers.keys()], clock: this.timeline, lastFeedback: this.lastFeedback,
      dispatches: this.dispatches, maxDispatchMs: this.maxDispatchMs,
      context: this.ctx?.state, ...this.orchestra?.status() }
  }

  reset() {
    this.orchestra?.stop()
    this.quiet()
    this.nextBeat = this.beat = 0
    this.dispatches = this.maxDispatchMs = 0
    this.ready = true
    this.nextGlint = 0
  }
  private master?: GainNode
  private air?: GainNode
  private filter?: BiquadFilterNode
  private nextBeat = 0
  private beat = 0
  private ready = true
  private nextGlint = 0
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
        this.orchestra = new Orchestra(ctx, this.samples, master)
        const airData = silkNoise(ctx.sampleRate)
        const noise = ctx.createBuffer(1, airData.length, ctx.sampleRate)
        noise.getChannelData(0).set(airData)
        const src = ctx.createBufferSource()
        src.buffer = noise
        src.loop = true
        const filter = this.filter = windFilter(ctx)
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

  step(out: Result, rate = 1) {
    this.wandCue = false
    const ctx = this.ctx
    if (out.actions.includes('sound')) this.muted = !this.muted
    if (!ctx || !this.master || !this.air || !this.filter || ctx.state !== 'running') return
    const now = ctx.currentTime
    const cfg = tuning.audio
    const act = out.act
    this.master.gain.setTargetAtTime(this.muted ? 0 : cfg.volume, now, 0.012)
    const speed = out.breakTrail || out.calibration.active || !out.wand ? 0 : out.wand.feedbackSpeed
    const { power, cutoff, gain } = windResponse(speed)
    this.wandCue = !this.muted && cfg.volume > 0 && power > 0.05
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.03)
    this.air.gain.setTargetAtTime(gain, now, power > 0.05 ? 0.012 : 0.042)
    if (power < 0.06) this.ready = true
    const glint = power > 0.21 && this.ready && now >= this.nextGlint
    const fundamental = out.actions.length || glint ? 440 * 2 ** ((arpeggio(Math.floor(act.beats))[1] - 69) / 12) : 0
    // Put the direct cue on the audio thread first. A cold bank or a busy
    // orchestral downbeat must not delay the wand's immediate response.
    for (const action of out.actions) {
      switch (action) {
        case 'swirl':
          this.chime(fundamental, 0.30, 0.045, now, 1.002)
          this.chime(2*fundamental, 0.26, 0.023, now + 0.008, 1.003)
          break
        case 'lift':
          this.chime(fundamental, 0.42, 0.038, now, 1.5)
          this.chime(2*fundamental, 0.285, 0.022, now, 1.5)
          break
        case 'flick':
          this.chime(2*fundamental, 0.23, 0.036, now, 1.001)
          this.chime(4.005*fundamental, 0.133, 0.011, now, 1.001)
          break
        case 'slash': this.chime(670, 0.206, 0.135, now, 0.39); break
        case 'hold': this.chime(368, 0.71, 0.11); this.chime(742, 0.6, 0.065); break
        case 'press': this.chime(258, 0.4, 0.13, now, 0.57); break
        case 'raise': this.chime(312, 0.47, 0.1, now, 1.85); break
        case 'calibrated': case 'sound': case 'recenter': case 'replay':
          this.chime(1110, 0.75, 0.115)
          this.chime(2234, 0.43, 0.047)
          break
      }
    }
    if (out.actions.length) {
      this.lastFeedback = now
      if (import.meta.env.DEV && !this.muted && out.frame.musicTime === this.timeline &&
          out.actions.some(k => k === 'swirl' || k === 'lift' || k === 'flick')) {
        // Measures input sample to Web Audio enqueue on live frames only.
        // Device output buffering and physical motion latency are separate.
        this.dispatches++
        this.maxDispatchMs = Math.max(this.maxDispatchMs, performance.now() - this.sampledAt)
      }
    }
    this.orchestra?.volume(cfg.music)
    this.orchestra?.sync(act,rate)
    if (glint) {
      this.orchestra?.shimmer(act, power)
      const f = fundamental * 2
      this.chime(f, 0.67, 0.024 * power, now, 0.999)
      this.chime(2.003 * f, 0.51, 0.013 * power, now + 0.012, 0.998)
      this.chime(3.008 * f, 0.34, 0.005 * power, now + 0.025, 0.998)
      this.nextGlint = now + 0.23
      this.ready = false
    }
    if (!cfg.metronome) {
      this.nextBeat = this.beat = 0
    } else {
      if (!this.nextBeat || this.nextBeat < now - 0.09 || (act.running && act.elapsed === 0)) {
        this.beat = Math.ceil(act.pulse - .018)
        this.nextBeat = now + (this.beat - act.pulse)*BEAT/rate
      }
      if (this.nextBeat <= now + 0.09) {
        this.chime(this.beat++ % 3 === 0 ? 925 : 618, 0.048, 0.09, Math.max(now, this.nextBeat))
        this.nextBeat += BEAT / rate
      }
    }
  }
}
