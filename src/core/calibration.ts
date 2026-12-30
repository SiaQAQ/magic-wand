import { Vector3 } from 'three'
import { tuning } from '../config'
import { clamp, direction, type Head, type Mode, type Tracked, type Wand } from './types'

const cfg = tuning.calibration
const key = 'living-atelier.m1.tip.v1'
export const modes: Mode[] = ['controller', 'hand', 'desktop']
export type Offsets = Partial<Record<Mode, number[]>>

export function validOffset(v: Vector3) {
  const length = v.length()
  return Number.isFinite(length) && length >= cfg.near && length <= cfg.far
}

export class Profiles {
  private data: Offsets = {}
  persistent = false
  constructor(private store?: Pick<Storage, 'getItem' | 'setItem'>, initial?: Offsets) {
    try {
      const offsets = initial ?? JSON.parse(store?.getItem(key) ?? '{}')
      for (const mode of modes) {
        const a = offsets?.[mode]
        if (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) && validOffset(new Vector3(...a))) {
          this.data[mode] = [...a]
        }
      }
      this.persistent = !!store
    } catch { /* Corrupt or blocked storage cannot prevent entering passthrough. */ }
  }

  get(mode: Mode) {
    const v = this.data[mode]
    return v ? new Vector3().fromArray(v) : new Vector3(0, 0, -cfg[mode])
  }

  save(mode: Mode, offset: Vector3) {
    if (!validOffset(offset)) return false
    this.data[mode] = offset.toArray()
    if (this.store) {
      try {
        this.store.setItem(key, JSON.stringify(this.data))
        this.persistent = true
      } catch { this.persistent = false }
    }
    return true
  }

  snapshot(): Offsets { return structuredClone(this.data) }
}

export function tipOffset(hand: Tracked, goal: Vector3) {
  return goal.clone().sub(hand.p).applyQuaternion(hand.q.clone().invert())
}

export class Calibration {
  active = false
  center = new Vector3()
  progress = 0
  started = 0
  private steadySince?: number
  private steadyPoint = new Vector3()
  private steadyOffset = new Vector3()
  private samples = 0
  private dragging?: Vector3
  private initialMode?: Mode
  private pendingRelease = false

  start(head: Head, t: number, hand?: Tracked | null) {
    this.active = true
    this.started = t
    this.progress = 0
    this.steadySince = undefined
    this.dragging = undefined
    this.initialMode = hand?.mode
    this.pendingRelease = !!hand?.pressed
    this.center.copy(direction(head.q)).multiplyScalar(cfg.distance).add(head.p)
  }

  cancel() {
    this.active = false
    this.dragging = undefined
    this.progress = 0
    this.steadySince = undefined
    return 'cancel' as const
  }

  update(t: number, wand: Wand | null, left: Tracked | null, profiles: Profiles) {
    if (!this.active) return
    const age = t - this.started
    if (age > cfg.timeout) return this.cancel()
    if (!wand || !wand.hand.reliable || (this.dragging && !left?.reliable)) {
      this.progress = 0
      this.steadySince = undefined
      return
    }
    const hand = wand.hand
    if (this.initialMode !== undefined && this.initialMode !== hand.mode) return this.cancel()
    this.initialMode = hand.mode
    if (!hand.pressed) this.pendingRelease = false
    const confirm = !this.pendingRelease && hand.clicked
    const pinch = left?.pinch
    if (!this.dragging && left?.clicked && pinch && pinch.distanceTo(wand.tip) < 0.083) {
      this.dragging = pinch.clone()
    }
    if (this.dragging) {
      if (left?.pressed) {
        if (pinch && validOffset(tipOffset(hand, pinch))) this.dragging.copy(pinch)
        wand.tip.copy(this.dragging)
        this.center.copy(this.dragging)
        return
      }
      this.center.copy(this.dragging)
    }
    const local = tipOffset(hand, this.center)
    const along = wand.axis.dot(this.center.clone().sub(hand.p).normalize())
    const aligned = hand.mode === 'desktop' ? wand.tip.distanceTo(this.center) < 0.037
      : along > (hand.mode === 'controller' ? 0.90 : 0.58)
    // A real pencil can be far shorter than the default wand. Do not require
    // its uncalibrated virtual tip to already be at the ring.
    const manual = !!(this.dragging || (age > 0.14 && (confirm || left?.clicked)))
    const stable = aligned && age > 0.22 && wand.feedbackSpeed < cfg.stillSpeed &&
      hand.speed < cfg.stillSpeed * 1.5 && hand.angular < 0.47
    if (!validOffset(local) || (!manual && !stable)) {
      this.steadySince = undefined
      this.progress = 0
      return
    }
    if (this.steadySince === undefined || this.steadyPoint.distanceTo(wand.tip) > 0.018) {
      this.steadySince = t
      this.steadyPoint.copy(wand.tip)
      this.samples = 0
    }
    // Average only the uninterrupted, stationary part of an automatic
    // calibration. A deliberate trigger or pinch still uses that exact tip.
    this.steadyOffset.lerp(local, 1 / ++this.samples)
    this.progress = clamp((t - this.steadySince) / cfg.stableTime)
    if (manual || this.progress >= 1) {
      if (profiles.save(hand.mode, manual ? local : this.steadyOffset)) {
        this.active = false
        this.dragging = undefined
        return 'calibrated' as const
      }
    }
  }
}
