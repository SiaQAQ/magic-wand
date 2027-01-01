import { tuning } from '../config'
import { banks, type Instrument } from '../config/audio'
import { BEAT, BEATS, type FirstAct } from '../act/performance'
import { arpeggio, bars, score, type Note } from '../act/score'
import { clamp } from '../core/types'

const instruments = Object.keys(banks) as Instrument[]
const panorama: Record<Instrument, number> = {
  cello: 0.08, pizz: 0.27, viola: 0.39, harp: 0.13, clarinet: -0.37, flute: -0.56, celesta: -0.23,
}

export function zone(instrument: Instrument, key: number) {
  const { roots, seconds } = banks[instrument]
  let index = 0
  for (let i = 1; i < roots.length; i++) {
    if (Math.abs(roots[i] - key) < Math.abs(roots[index] - key)) index = i
  }
  return { rate: 2 ** ((key - roots[index]) / 12), offset: index * seconds, seconds }
}

export class Library {
  buffers = new Map<Instrument, AudioBuffer>()
  private substitutes = new Map<Instrument, AudioBuffer>()
  private request?: Promise<void[]>

  preload() {
    // All banks are our own 16-bit mono RIFF files. Preserve sample boundaries
    // without an AudioContext or user activation while the player looks around.
    return this.request ??= Promise.all(instruments.map(async name => {
      try {
        const bank = banks[name]
        const data = await (await fetch(import.meta.env.BASE_URL + bank.path)).arrayBuffer()
        const view = new DataView(data)
        const rate = view.getUint32(24, true)
        const length = Math.round(bank.roots.length * rate * bank.seconds)
        if (rate !== 22050 || view.getUint16(22,true) !== 1 || data.byteLength !== length * 2 + 44 ||
            view.getUint32(0) !== 0x52494646 || view.getUint16(34,true) !== 16) throw Error('Wrong bank format')
        const buffer = new AudioBuffer({ numberOfChannels: 1, sampleRate: rate, length })
        const pcm = buffer.getChannelData(0)
        for (let i = 0; i < length; ++i) pcm[i] = view.getInt16(44 + 2*i, true) / 32768
        this.buffers.set(name, buffer)
      } catch {
        if (import.meta.env.DEV) console.warn('Using local resonator until a sample bank is available', name)
      }
    }))
  }

  get(name: Instrument, key: number) {
    const sampled = this.buffers.get(name)
    if (sampled) return { buffer: sampled, ...zone(name, key) }
    // A cold connection must not swallow the first downbeat. Only substitute
    // a missing bank. Existing voices finish before its real sample takes over.
    const pluck = name === 'harp' || name === 'pizz' || name === 'celesta'
    const root = name === 'cello' || name === 'pizz' ? 45 : name === 'celesta' ? 77 : 65
    let buffer = this.substitutes.get(name)
    if (!buffer) {
      const rate = 22050, freq = 440 * 2 ** ((root-69)/12)
      buffer = new AudioBuffer({ numberOfChannels: 1, sampleRate: rate, length: rate * 2 })
      const dst = buffer.getChannelData(0)
      for (let i = 0; i < dst.length; ++i) {
        const t = i / rate
        const a = 2 * Math.PI * freq * t + (pluck ? 0 : 0.085*Math.sin(32*t))
        const core = Math.sin(a) + 0.4*Math.sin(a*2.002) + 0.21*Math.sin(a*3.007) + 0.11*Math.sin(a*4.02)
        dst[i] = core * 0.145 * (pluck ? Math.exp(-4.3*t) : (1-Math.exp(-22*t))*(1+0.12*Math.sin(9*t)))
      }
      this.substitutes.set(name,buffer)
    }
    return { buffer, rate: 2 ** ((key - root) / 12), offset: 0, seconds: 2 }
  }
}

function chamber(ctx: BaseAudioContext) {
  // Very short stereo room response with distinct early reflections.
  const rate = ctx.sampleRate, count = Math.floor(rate * 1.06)
  const impulse = ctx.createBuffer(2, count, rate)
  for (let c = 0; c < 2; c++) {
    const v = impulse.getChannelData(c)
    let low = 0, seed = 1931 + c * 445
    for (let i = Math.floor(0.026 * rate); i < count; ++i) {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
      low = 0.63 * low + 0.37 * (seed / 2147483648 - 1)
      v[i] = 0.067 * low * Math.exp(-5.3*i/count)
    }
    for (const [time,level] of [[0.013,0.22],[0.021,-0.16],[0.042,0.105],[0.054,0.07]]) {
      v[Math.floor(rate * (time + c*0.0027))] += level
    }
  }
  const convolver = ctx.createConvolver()
  convolver.normalize = false
  convolver.buffer = impulse
  return convolver
}

export class Orchestra {
  private channels = new Map<Instrument,StereoPannerNode>()
  private active = new Map<AudioBufferSourceNode,GainNode>()
  private origin = 0
  private serial = -1
  private bed = 0
  private dance = 0
  private firstDance = Infinity
  private lastPluck = -Infinity
  private speed = 1
  private nextShimmer = 0
  private music: GainNode
  private level = tuning.audio.music
  private base = 0
  private counters = this.newCounts()
  private responseCount = 0
  private shimmerCount = 0

  constructor(private ctx: BaseAudioContext, private library: Library, output: AudioNode) {
    const music = this.music = ctx.createGain()
    music.gain.value = tuning.audio.music
    const room = chamber(ctx)
    const wet = ctx.createGain()
    wet.gain.value = 0.25
    music.connect(output)
    music.connect(room).connect(wet).connect(output)
    for (const name of instruments) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = panorama[name]
      pan.connect(music)
      this.channels.set(name,pan)
    }
  }

  private newCounts() { return { cello:0, pizz:0, viola:0, clarinet:0, flute:0, harp:0, celesta:0 } }

  status() {
    return { banks: this.library.buffers.size, origin: this.origin, scheduled: {...this.counters},
      firstDanceBeat: this.firstDance, activeVoices: this.active.size,
      responses: this.responseCount, shimmers: this.shimmerCount }
  }

  stop() {
    const now = this.ctx.currentTime
    for (const [source, envelope] of this.active) {
      envelope.gain.cancelScheduledValues(now)
      envelope.gain.setTargetAtTime(0, now, 0.012)
      source.stop(now + 0.055)
    }
    this.active.clear()
    this.serial = -1
    this.nextShimmer = 0
  }

  private note(instrument: Instrument, key: number, when: number, length: number, level: number) {
    const ctx = this.ctx
    const { buffer, rate, offset, seconds } = this.library.get(instrument, key)
    const source = ctx.createBufferSource(), gain = ctx.createGain()
    source.buffer = buffer
    source.playbackRate.value = rate
    const start = Math.max(when, ctx.currentTime)
    const duration = Math.min(length, (seconds - 0.005) / rate)
    if (duration < 0.012) return
    const bow = instrument === 'cello' || instrument === 'viola'
    const wind = instrument === 'flute' || instrument === 'clarinet'
    const attack = Math.min(duration*0.18, bow ? 0.036 : wind ? 0.012 : 0.0015)
    const release = Math.min(duration*0.42, bow ? 0.185 : wind ? 0.095 : 0.22)
    const a = gain.gain
    a.value = 0
    a.setValueAtTime(0, start)
    a.linearRampToValueAtTime(level, start + attack)
    a.setValueAtTime(level, start + duration - release)
    a.linearRampToValueAtTime(0, start + duration)
    source.connect(gain).connect(this.channels.get(instrument)!)
    source.onended = () => {
      this.active.delete(source)
      gain.disconnect()
      source.disconnect()
    }
    this.active.set(source,gain)
    source.start(start, offset)
    source.stop(start + duration)
    this.counters[instrument]++
  }

  shimmer(act: FirstAct, power: number) {
    const now = this.ctx.currentTime
    if (now < this.nextShimmer) return
    const tones = arpeggio(Math.floor(act.beats))
    this.note('harp', tones[2], now, 0.72, 0.073*power)
    this.note('celesta', tones[1]+12, now+0.037, 0.51, 0.031*power)
    this.shimmerCount++
    this.nextShimmer = now + 0.36
  }

  private schedule(events: Note[], cursor: number, until: number) {
    while (cursor < events.length && events[cursor].beat <= until) {
      const event = events[cursor++]
      const at = this.origin + event.beat*BEAT/this.speed
      if (at + 0.048 < this.ctx.currentTime) continue
      this.note(event.instrument, event.key, at, event.beats*BEAT/this.speed, event.level)
    }
    return cursor
  }

  sync(act: FirstAct, speed = 1) {
    const now = this.ctx.currentTime
    if (!act.running) {
      if (this.serial >= 0) this.stop()
      return
    }
    const origin = now - act.elapsed/speed
    if (this.serial !== act.run || speed !== this.speed || Math.abs(this.origin - origin) > 0.18) {
      this.stop()
      this.origin = origin
      this.speed = speed
      this.serial = act.run
      this.firstDance = Infinity
      this.lastPluck = -Infinity
      this.counters = this.newCounts()
      this.responseCount = this.shimmerCount = 0
      this.bed = this.dance = 0
      this.base = act.beats
    }
    const until = act.beats + 0.34 * speed / BEAT
    this.bed = this.schedule(score.bed, this.bed, until)
    if (act.entry >= BEATS) return
    if (this.firstDance === Infinity) {
      this.firstDance = act.entry
      const start = act.entry
      while (this.dance < score.dance.length && score.dance[this.dance].beat < start) this.dance++
      // Cover an entrance on an otherwise tied note or on the final chord.
      const joining = score.dance.filter(n => n.beat === start)
      const chord = bars[Math.floor(start/3)]
      const when = this.origin + start*BEAT/speed
      if (start >= this.base && !joining.some(n => n.instrument === 'clarinet' || n.instrument === 'flute'))
        this.note('clarinet', chord[2], when, 0.51, 0.16)
      if (start >= this.base && !joining.some(n => n.instrument === 'celesta'))
        this.note('celesta', chord[3]+12, when, 0.69, 0.15)
    }
    this.dance = this.schedule(score.dance, this.dance, until)
    if (act.lastPerfect > this.lastPluck) {
      this.lastPluck = act.lastPerfect
      if (Math.abs(this.lastPluck-act.beats) > 0.46) return
      const at = Math.max(now, this.origin + this.lastPluck*BEAT/speed)
      const pitches = arpeggio(this.lastPluck)
      this.responseCount++
      for (let i = 0; i < pitches.length; ++i) {
        const delay = (0.051*i + 0.0044*i*i) / speed
        this.note('harp', pitches[i], at + delay, 1.16, 0.349 - i*0.022)
      }
    }
  }

  volume(v: number) {
    if (this.level === v) return
    this.level = v
    this.music.gain.setTargetAtTime(clamp(v,0,1.35), this.ctx.currentTime, 0.031)
  }
}
