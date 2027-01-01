import type { Result } from '../core/engine'
import type { Action } from '../core/types'
import { BEATS } from '../act/performance'
import { tuning } from '../config'

export class SessionStats {
  frames = 0
  gaps = { right: 0, left: 0 }
  predicted = { right: 0, left: 0 }
  sources: Record<string, number> = {}
  counts: Partial<Record<Action, number>> = {}
  last = '—'
  mode = '—'
  fps = 0
  calls = 0
  triangles = 0
  private maxCalls = 0
  private maxTriangles = 0
  private wall = false
  private act = { count: 0, bar: 0, seconds: 0, entryBeat: null as number | null, hits: 0, misses: 0, completed: 0 }
  private lastBow = 0
  private total = 0
  private intervals = 0
  private bin = new Uint32Array(401)
  private fpsT?: number
  private fpsN = 0
  private prior?: number
  private started?: number
  private firstWandMs?: number
  private firstVisibleWandMs?: number
  private firstRibbonMs?: number
  private firstWandAudioMs?: number
  private firstMotionMs?: number
  private firstCastMs?: number
  private longest = 0
  private longFrames = 0
  private layouts = new Set<string>()

  sample(out: Result, visibleWand: boolean, ribbon: boolean, wandAudio: boolean) {
    const { frame, wand, left, actions } = out
    const t = frame.t
    this.started ??= t
    const elapsed = Math.round((t - this.started) * 1000)
    this.layouts.add(frame.layout.kind)
    this.wall ||= !!frame.layout.wall
    this.maxCalls = Math.max(this.maxCalls,this.calls)
    this.maxTriangles = Math.max(this.maxTriangles,this.triangles)
    const a=out.act
    if (a.run && a.phase !== 'waiting') {
      this.act.count = a.run
      this.act.bar = a.bar
      this.act.seconds = a.elapsed
      this.act.entryBeat = a.entry < BEATS ? a.entry + 1 : null
      this.act.hits = a.hits
      this.act.misses = a.missed
      if (a.phase === 'bow' && this.lastBow !== a.run) {
        this.lastBow = a.run
        this.act.completed++
      }
    }
    if (wand) this.firstWandMs ??= elapsed
    if (visibleWand) this.firstVisibleWandMs ??= elapsed
    if (ribbon) this.firstRibbonMs ??= elapsed
    if (wandAudio) this.firstWandAudioMs ??= elapsed
    if (wand && !out.breakTrail && !out.calibration.active && wand.feedbackSpeed > tuning.paint.startSpeed) this.firstMotionMs ??= elapsed
    if (actions.some(a => ['swirl','lift','slash','flick'].includes(a))) this.firstCastMs ??= elapsed
    if (this.prior !== undefined && t > this.prior) {
      const dt = t - this.prior
      this.longest = Math.max(this.longest, dt)
      if (dt > 0.020000001) this.longFrames++
      this.total += dt
      this.intervals++
      this.bin[Math.min(Math.round(dt * 4000), this.bin.length - 1)]++
      this.fpsT ??= t
      if (t - this.fpsT >= 0.6) {
        this.fps = this.fpsN / (t - this.fpsT)
        this.fpsT = t
        this.fpsN = 0
      }
      this.fpsN++
    }
    this.prior = t
    this.frames++
    if (!frame.right) this.gaps.right++
    if (!frame.left) this.gaps.left++
    if (wand?.hand.predicted) this.predicted.right++
    if (left?.predicted) this.predicted.left++
    this.mode = (frame.right?.mode ?? '—') + ' / ' + (frame.left?.mode ?? '—')
    this.sources[this.mode] = 1 + (this.sources[this.mode] ?? 0)
    for (const name of actions) {
      this.counts[name] = (this.counts[name] ?? 0) + 1
      this.last = name
    }
  }

  private percentile(p: number) {
    let count = 0
    for (let i = 0; i < this.bin.length; i++) {
      count += this.bin[i]
      if (count >= this.intervals * p) return i / 4
    }
    return 0
  }

  summary() {
    return {
      frames: this.frames, seconds: this.total, meanHz: this.intervals / (this.total || 1),
      p50ms: this.percentile(0.5), p95ms: this.percentile(0.95), p99ms: this.percentile(0.99),
      longFramesOver20ms: this.longFrames, longestFrameMs: Math.round(this.longest * 10000) / 10,
      sourceFramesRightLeft: this.sources, missingFrames: this.gaps,
      predictedFrames: this.predicted, events: this.counts,
      layoutKinds: Array.from(this.layouts), firstWandMs: this.firstWandMs,
      firstVisibleWandMs: this.firstVisibleWandMs, firstRibbonMs: this.firstRibbonMs,
      firstWandAudioMs: this.firstWandAudioMs,
      firstMotionMs: this.firstMotionMs, firstCastMs: this.firstCastMs,
      callsLast: this.calls, trianglesLast: this.triangles,
      maxCalls: Math.max(this.maxCalls,this.calls), maxTriangles: Math.max(this.maxTriangles,this.triangles),
      portraitOnWall: this.wall, act: { ...this.act },
    }
  }
}
