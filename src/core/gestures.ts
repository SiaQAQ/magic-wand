import { Vector3 } from 'three'
import { tuning } from '../config'
import { UP, clamp, direction, type Gesture, type Head, type Layout, type Spell, type Tracked, type Wand } from './types'

const cfg = tuning.gestures
const radius = () => tuning.stage.targetRadius

// Closest point on the *segment*, including both endpoints. Inputs are in
// target-relative coordinates, so a moving pot can cross the ray as well.
export function sweepHits(a: Vector3, b: Vector3, r: number) {
  const d = b.clone().sub(a)
  const l = d.lengthSq()
  return a.clone().addScaledVector(d, l > 1e-12 ? clamp(-a.dot(d) / l) : 0).lengthSq() <= r * r
}

export function rayMiss(origin: Vector3, axis: Vector3, goal: Vector3) {
  const rel = goal.clone().sub(origin)
  const distance = rel.dot(axis)
  return distance <= 0 ? Infinity : rel.addScaledVector(axis, -distance).length()
}

export type Motion = {
  t: number
  point: Vector3
  speed: number
  angular: number
  aimed: boolean
  projection: Vector3 | null
  tipRelative: Vector3
}

export function observation(t: number, wand: Wand, stage: Layout, head: Head, goal: Vector3, hint: boolean): Motion {
  const desktop = wand.hand.mode === 'desktop'
  const origin = desktop ? head.p : wand.hand.p
  const axis = desktop ? wand.tip.clone().sub(origin).normalize() : wand.axis
  const to = goal.clone().sub(origin)
  const r = radius() + Math.tan(cfg.cone * (hint ? cfg.assist : 1)) * to.length() * 0.66
  const normal = new Vector3(0, 0, -1).applyAxisAngle(UP, stage.yaw)
  const along = axis.dot(normal)
  const projection = along > 0.12 ? axis.clone().multiplyScalar(to.dot(normal) / along).sub(to) : null
  const tipRelative = wand.tip.clone().sub(goal)
  return {
    t, point: wand.normalized.clone().applyAxisAngle(UP, -stage.yaw),
    speed: wand.speed, angular: wand.hand.angular,
    aimed: rayMiss(origin, axis, goal) < r || tipRelative.length() < radius() * 1.3,
    projection, tipRelative,
  }
}

type Axis = 'x' | 'y' | 'z'
const planes: [Axis, Axis][] = [['x', 'y'], ['x', 'z'], ['y', 'z']]

// Winding is measured about the player's *own* short arc. The aim cone
// associates it with the pot. No particular circle centre or scale is required.
class Winding {
  private nodes: Motion[] = []
  private lastMoving = -Infinity
  private lastAimed = -Infinity
  private wasTurning = -Infinity

  clear() {
    this.nodes.length = 0
    this.lastMoving = this.lastAimed = this.wasTurning = -Infinity
  }

  turning(t: number) { return t - this.wasTurning < 0.19 }

  add(m: Motion, hint: boolean): boolean {
    const nodes = this.nodes
    if (m.t - this.lastMoving > cfg.swirlGap) this.clear()
    if (m.aimed) this.lastAimed = m.t
    if (m.speed > 0.058) this.lastMoving = m.t
    while (nodes.length && m.t - nodes[0].t > cfg.swirlSeconds) nodes.shift()
    if (nodes.length && nodes[nodes.length - 1].point.distanceToSquared(m.point) < 0.0065 ** 2) return false
    nodes.push(m)
    if (nodes.length < 8 || m.t - this.lastAimed > 0.33) return false

    const minRadius = cfg.swirlRadius / (hint ? cfg.assist : 1)
    // Try overlapping starting positions to let an approach stroke fall
    // outside the measured arc. At most twelve candidate windows per sample.
    const stride = Math.max(2, Math.ceil(nodes.length / 12))
    let path3d = 0
    for (let i = 1; i < nodes.length; ++i) path3d += nodes[i - 1].point.distanceTo(nodes[i].point)
    for (let start = 0; start <= nodes.length - 8; start += stride) {
      if (m.t - nodes[start].t < 0.17) break
      if (start) {
        for (let j = start - stride; j < start; ++j) path3d -= nodes[j].point.distanceTo(nodes[j + 1].point)
      }
      const gap3d = m.point.distanceTo(nodes[start].point)
      if (gap3d > path3d * 0.78) continue
      for (const [a, b] of planes) {
        let minA = Infinity, minB = Infinity, maxA = -Infinity, maxB = -Infinity
        for (let i = start; i < nodes.length; ++i) {
          const p = nodes[i].point
          minA = Math.min(minA, p[a])
          minB = Math.min(minB, p[b])
          maxA = Math.max(maxA, p[a])
          maxB = Math.max(maxB, p[b])
        }
        const w = maxA - minA, h = maxB - minB
        if (Math.min(w, h) < minRadius * 1.45 || Math.min(w, h) < Math.max(w, h) * 0.38) continue
        const cx = (minA + maxA) / 2, cy = (minB + maxB) / 2
        let signed = 0, total = 0, lastX = 0, lastY = 0, good = 0, jumps = false
        let length = 0, firstX = 0, firstY = 0
        for (let i = start; i < nodes.length; ++i) {
          const p = nodes[i].point
          const x = (p[a] - cx) / w, y = (p[b] - cy) / h
          if (x * x + y * y > 0.078) good++
          if (i === start) {
            firstX = x
            firstY = y
          } else {
            length += Math.hypot(x - lastX, y - lastY)
            const da = Math.atan2(lastX * y - lastY * x, lastX * x + lastY * y)
            if (Math.abs(da) > 1.2) { jumps = true; break }
            signed += da
            total += Math.abs(da)
          }
          lastX = x
          lastY = y
        }
        const turn = Math.abs(signed)
        if (jumps || turn < 0.79 * total || good < (nodes.length - start) * 0.85) continue
        if (turn > 3.32) this.wasTurning = m.t
        // A shallow arc also wraps around the centre of its own bounding
        // box. Reject it if the endpoints are still far apart for its length.
        const chord = Math.hypot(lastX - firstX, lastY - firstY)
        if (gap3d < path3d * 0.42 && chord < length * (hint ? 0.41 : 0.38) &&
            turn >= cfg.swirlAngle / (hint ? Math.sqrt(cfg.assist) : 1)) {
          this.clear()
          this.wasTurning = m.t
          return true
        }
      }
    }
    return false
  }
}

export class RightGestures {
  private winding = new Winding()
  private stroke: Motion[] = []
  private prev?: Motion
  private nextTime = -Infinity
  private blockStroke = false
  private stillSince?: number

  reset() {
    this.winding.clear()
    this.stroke.length = 0
    this.prev = undefined
    this.nextTime = -Infinity
    this.blockStroke = false
    this.stillSince = undefined
  }

  step(m: Motion, hint: boolean): Spell | undefined {
    const prev = this.prev
    this.prev = m
    if (!prev) {
      this.winding.add(m, hint)
      return
    }
    const slow = m.speed < 0.095 && m.angular < 0.49
    // A slow return to centre followed by a fresh lift may describe two
    // sides of a loop. A sustained pause separates those intentions.
    if (slow) this.stillSince ??= m.t
    else {
      const acceleration = (m.speed - prev.speed) / Math.max(0.002, m.t - prev.t)
      if (this.stillSince !== undefined && m.t - this.stillSince > 0.085 && acceleration > 2.2) {
        this.winding.clear()
      }
      this.stillSince = undefined
    }
    if (this.winding.add(m, hint) && m.t >= this.nextTime) return this.commit('swirl', m.t)
    const s = this.stroke
    if (this.blockStroke) {
      if (slow || m.t > this.nextTime + 0.25) this.blockStroke = false
      return
    }
    if (m.t < this.nextTime || (!s.length && slow)) return
    if (!s.length) s.push(prev)
    s.push(m)
    while (s.length > 2 && m.t - s[0].t > cfg.window) s.shift()
    const first = s[0]
    const age = m.t - first.t
    const d = m.point.clone().sub(first.point)
    const travel = d.length()
    let path = 0, peak = 0, omega = 0, peakTime = first.t, peakX = 0, peakY = 0
    let aimed = false, crossing = false
    const v = new Vector3()
    for (let i = 1; i < s.length; ++i) {
      const a = s[i - 1], b = s[i]
      const dt = Math.max(b.t - a.t, 1 / 360)
      v.subVectors(b.point, a.point)
      path += v.length()
      peakX = Math.max(peakX, Math.abs(v.x) / dt)
      peakY = Math.max(peakY, v.y / dt)
      if (b.speed > peak) { peak = b.speed; peakTime = b.t }
      omega = Math.max(omega, b.angular)
      aimed ||= b.aimed || a.aimed
      crossing ||= !!(a.projection && b.projection && sweepHits(a.projection, b.projection, radius() * 1.22)) ||
        sweepHits(a.tipRelative, b.tipRelative, radius() * 1.2)
    }
    const ratio = travel / (path || 1)
    const stop = m.speed < Math.max(0.085, peak * cfg.stopRatio) && m.t > peakTime &&
      (prev.speed < peak * 0.62 || m.speed < 0.09)
    const ready = age > 0.042 || (path > 0.18 && crossing)
    if (ready && !this.winding.turning(m.t) && ratio > 0.83) {
      const tail = m.point.clone().sub(s[Math.max(0, Math.floor((s.length - 1) * 0.68))].point)
      const straight = ratio > 0.988 && (tail.length() < 0.009 || tail.dot(d) > 0.975 * tail.length() * travel)
      if (straight || (stop && ratio > 0.91)) {
        if (crossing && Math.abs(d.x) >= cfg.slashTravel && Math.abs(d.x) > travel * 0.77 &&
            peakX >= cfg.slashSpeed) return this.commit('slash', m.t)
        if (aimed && d.y >= cfg.liftTravel && d.y > travel * 0.72 &&
            peakY >= cfg.liftSpeed) return this.commit('lift', m.t)
      }
      if (stop && aimed && age <= 0.29 && m.t - peakTime < 0.145 && travel >= cfg.flickTravel &&
          (peak >= cfg.flickSpeed || omega >= cfg.flickAngular) && travel <= 0.21) {
        return this.commit('flick', m.t)
      }
    }
    if (slow) s.length = 0
  }

  private commit(name: Spell, t: number) {
    this.stroke.length = 0
    this.nextTime = t + cfg.cooldown
    this.blockStroke = true
    if (name !== 'swirl') this.winding.clear()
    return name
  }
}

export class LeftGestures {
  private history: { t: number, y: number }[] = []
  private sign = 0
  private lastActive = -Infinity
  power = 0

  reset() {
    this.history.length = 0
    this.sign = 0
    this.lastActive = -Infinity
    this.power = 0
  }

  step(t: number, hand: Tracked | null, goal: Vector3): Gesture | undefined {
    this.power = 0
    if (!hand?.reliable || hand.pressed || !hand.open) {
      this.reset()
      if (hand?.clicked) {
        const axis = hand.ray ?? direction(hand.q)
        if (hand.mode === 'desktop' || rayMiss(hand.p, axis, goal) < radius() + 0.47 ||
            hand.p.distanceTo(goal) < 0.55) return 'hold'
      }
      return
    }
    const h = this.history
    h.push({ t, y: hand.p.y })
    while (h.length > 1 && t - h[0].t > 0.27) h.shift()
    const dy = hand.p.y - h[0].y
    const speed = dy / Math.max(0.01, t - h[0].t)
    if (Math.abs(dy) >= cfg.leftTravel && Math.abs(speed) >= cfg.leftSpeed) {
      this.power = clamp(speed * 1.65, -1, 1)
      this.lastActive = t
      const sign = Math.sign(dy)
      if (this.sign !== sign) {
        this.sign = sign
        return sign > 0 ? 'raise' : 'press'
      }
    } else if (t - this.lastActive > 0.155) this.sign = 0
  }
}
