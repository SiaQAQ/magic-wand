import { Quaternion, Vector3 } from 'three'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { FRONT, type Frame, type Mode, type SourcePose, type Action } from '../src/core/types'
import { target } from '../src/core/stage'

export const head = { p: new Vector3(0, 1.55, 0), q: new Quaternion() }
export const layout = { p: new Vector3(0, 0.81, -1.18), yaw: 0, kind: 'fallback' as const }
export const goal = target(layout)
export const anchor = new Vector3(0.135, 1.24, -0.29)
export const axis = goal.clone().sub(anchor).normalize()
export const base = anchor.clone().addScaledVector(axis, 0.31)
export const source = (p: Vector3, mode: Mode = 'controller', dir = axis): SourcePose => ({
  p, mode, id: 1, q: new Quaternion().setFromUnitVectors(FRONT, dir), pressed: false, open: mode !== 'hand',
})
export const frame = (t: number, right: SourcePose | null, left: SourcePose | null = null): Frame =>
  ({ t, right, left, head, layout })

export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export interface Trial {
  mode: Mode
  rate: number
  length: number
  duration: number
  path: (u: number) => Vector3
  jitter?: number
  seed?: number
  wrist?: number
  yaw?: number
}

export function simulate(options: Trial) {
  const { mode, rate, length, duration, path, jitter = 0, seed = 66, wrist = 0, yaw = 0 } = options
  const rng = random(seed)
  const noise = () => (rng() - 0.5) * 2 * jitter
  const profiles = new Profiles()
  profiles.save(mode, new Vector3(0, 0, -length))
  const engine = new Engine(profiles)
  const events: Action[] = []
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
  for (let i = 0; i < (duration + 0.9) * rate; ++i) {
    const t = i / rate
    const u = Math.min(1, Math.max(0, (t - 0.38) / duration))
    const offset = path(u)
    const p = anchor.clone().addScaledVector(offset, 1 - wrist).add(new Vector3(noise(), noise(), noise()))
    const dir = axis.clone().multiplyScalar(0.31).addScaledVector(offset, wrist)
      .add(new Vector3(noise(), noise(), noise())).normalize()
    const hand = source(p.applyQuaternion(turn), mode, dir.applyQuaternion(turn))
    const f = frame(t, hand)
    f.layout = { ...layout, yaw, p: layout.p.clone().applyQuaternion(turn) }
    f.head = { ...head, q: turn }
    events.push(...engine.step(f).actions)
  }
  return events
}
