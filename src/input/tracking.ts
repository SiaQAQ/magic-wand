import { Quaternion, Vector3 } from 'three'
import { tuning } from '../config'
import { clamp, type SourcePose, type Tracked } from '../core/types'

const cfg = tuning.input
const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
const identity = new Quaternion()

// The logarithm of the shortest quaternion delta represents angular velocity
// without Euler-angle wraparound or sign flips between q and -q.
function deltaVector(a: Quaternion, b: Quaternion, dt: number) {
  const d = b.clone().multiply(a.clone().invert())
  const n = Math.hypot(d.x, d.y, d.z)
  const scale = n < 1e-8 ? 0 : (d.w < 0 ? -1 : 1) * 2 * Math.atan2(n, Math.abs(d.w)) / (n * dt)
  return new Vector3(d.x, d.y, d.z).multiplyScalar(scale)
}

export class OneEuroPose {
  private rawP = new Vector3()
  private rawQ = new Quaternion()
  private p = new Vector3()
  private q = new Quaternion()
  private dp = new Vector3()
  private dq = new Vector3()

  seed(p: Vector3, q: Quaternion) {
    this.rawP.copy(p)
    this.rawQ.copy(q)
    this.p.copy(p)
    this.q.copy(q)
    this.dp.setScalar(0)
    this.dq.setScalar(0)
  }

  update(p: Vector3, q: Quaternion, dt: number) {
    const k = alpha(cfg.derivativeCutoff, dt)
    this.dp.lerp(p.clone().sub(this.rawP).divideScalar(dt), k)
    this.dq.lerp(deltaVector(this.rawQ, q, dt), k)
    this.rawP.copy(p)
    this.rawQ.copy(q)
    this.p.lerp(p, alpha(cfg.minCutoff + cfg.beta * this.dp.length(), dt))
    this.q.slerp(q, alpha(cfg.minCutoff + cfg.angularBeta * this.dq.length(), dt))
    return { p: this.p.clone(), q: this.q.clone() }
  }
}

export class Tracker {
  private filter = new OneEuroPose()
  private last?: Tracked
  private lastT = -Infinity
  private velocity = new Vector3()
  private omega = new Vector3()
  private lost = false
  private recovery?: { start: number, p: Vector3, q: Quaternion }

  reset() {
    this.last = undefined
    this.lastT = -Infinity
    this.velocity.setScalar(0)
    this.omega.setScalar(0)
    this.lost = false
    this.recovery = undefined
  }

  private predict(age: number): Tracked | null {
    if (!this.last || age > cfg.occlusion) return null
    const dt = cfg.occlusion * (1 - (1 - clamp(age / cfg.occlusion)) ** 3) / 3
    const drift = this.velocity.clone().multiplyScalar(dt).clampLength(0, cfg.maxDrift)
    const turn = Math.min(cfg.maxTurn, this.omega.length() * dt)
    const rotation = turn > 1e-6 ? new Quaternion().setFromAxisAngle(this.omega.clone().normalize(), turn) : identity
    return {
      ...this.last, p: this.last.p.clone().add(drift), q: this.last.q.clone().premultiply(rotation),
      predicted: true, reliable: false, fresh: false, clicked: false, speed: 0, angular: 0,
    }
  }

  step(raw: SourcePose | null, t: number): Tracked | null {
    const age = t - this.lastT
    if (!raw) {
      this.lost = true
      const ghost = this.predict(age)
      if (!ghost) this.reset()
      return ghost
    }
    const last = this.last
    const fresh = !last || last.mode !== raw.mode || last.id !== raw.id || age <= 0 ||
      (this.lost ? age > cfg.occlusion : age > cfg.maxFrameGap)
    const dt = Math.max(age, 1 / 360)
    if (fresh) {
      this.reset()
      this.filter.seed(raw.p, raw.q)
    } else if (this.lost) {
      const ghost = this.predict(age)!
      this.recovery = { start: t, p: ghost.p, q: ghost.q }
      this.filter.seed(raw.p, raw.q)
      this.velocity.setScalar(0)
      this.omega.setScalar(0)
    }
    this.lost = false
    const { p, q } = this.filter.update(raw.p, raw.q, dt)
    const reliable = !fresh && !this.recovery
    if (this.recovery) {
      const a = clamp((t - this.recovery.start) / cfg.recover)
      const ease = a * a * (3 - 2 * a)
      p.lerp(this.recovery.p, 1 - ease)
      q.slerp(this.recovery.q, 1 - ease)
      if (a === 1) this.recovery = undefined
    } else if (reliable && last) {
      const gain = 1 - Math.exp(-44 * dt)
      this.velocity.lerp(p.clone().sub(last.p).divideScalar(dt), gain)
      this.omega.lerp(deltaVector(last.q, q, dt), gain)
    }
    const sample: Tracked = {
      ...raw, p, q, fresh, reliable, predicted: false,
      clicked: reliable && raw.pressed && last?.pressed === false,
      speed: this.velocity.length(), angular: this.omega.length(),
    }
    this.lastT = t
    this.last = sample
    return sample
  }
}
