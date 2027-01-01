import { Matrix4, Quaternion, Vector3 } from 'three'
import { tuning } from '../config'
import { direction, type SourcePose, type Side, type Tool } from '../core/types'
import type { Surface } from '../core/stage'

const toPoint = (v: DOMPointReadOnly) => new Vector3(v.x, v.y, v.z)
const toRotation = (v: DOMPointReadOnly) => new Quaternion(v.x, v.y, v.z, v.w).normalize()
export function transform(xr: XRRigidTransform) {
  return { p: toPoint(xr.position), q: toRotation(xr.orientation) }
}

export function readSurfaces(frame: XRFrame, space: XRReferenceSpace): Surface[] {
  const result: Surface[] = []
  try {
    for (const plane of frame.detectedPlanes ?? []) {
      if (plane.polygon.length < 3) continue
      const pose = frame.getPose(plane.planeSpace, space)
      if (!pose) continue
      const matrix = new Matrix4().fromArray(pose.transform.matrix)
      const up = matrix.elements[5]
      const vertical = Math.abs(up) < 0.14
      if (up < 0.985 && !vertical) continue
      const points = plane.polygon.map(p => toPoint(p).applyMatrix4(matrix))
      result.push({ points, label: plane.semanticLabel,
        normal: vertical ? new Vector3().setFromMatrixColumn(matrix, 1).normalize() : undefined })
    }
  } catch { /* Optional plane data may be unavailable, including after a permission change. */ }
  return result
}

type SourceState = { id: number, pinch: boolean, grip: boolean, shortcut?: Tool }
type Hands = Record<Side, SourcePose | null> & { command?: Tool }
type SessionWithTracked = XRSession & { trackedSources?: Iterable<XRInputSource> }

// The index, little and middle knuckles stay usable while the finger tips
// close around a pen. The hand frame is anatomical, not the OS menu ray.
export function readHand(xr: XRFrame, space: XRReferenceSpace, input: XRInputSource, state: SourceState) {
  const hand = input.hand!
  const joint = (name: XRHandJoint) => {
    const j = hand.get(name)
    const pose = j && xr.getJointPose?.(j, space)
    if (pose) return toPoint(pose.transform.position)
  }
  const wrist = joint('wrist')
  const index = joint('index-finger-phalanx-proximal')
  const pinky = joint('pinky-finger-phalanx-proximal')
  const middle = joint('middle-finger-phalanx-proximal')
  if (!wrist || !index || !pinky || !middle) return null
  const side = input.handedness === 'left' ? -1 : 1
  const span = index.distanceTo(pinky)
  const z = wrist.clone().sub(middle)
  if (span < 0.024 || z.length() < 0.025) return null
  z.normalize()
  const x = pinky.clone().sub(index).multiplyScalar(side).normalize()
  const y = z.clone().cross(x)
  if (y.lengthSq() < 0.15) return null
  y.normalize()
  x.crossVectors(y, z)
  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
  const p = middle.clone().lerp(wrist, 0.19).lerp(index, 0.39).addScaledVector(y, -0.016)
  const thumb = joint('thumb-tip'), finger = joint('index-finger-tip')
  const m = joint('middle-finger-tip'), r = joint('ring-finger-tip')
  const pinch = thumb && finger && thumb.clone().lerp(finger, 0.5)
  if (thumb && finger) {
    state.pinch = thumb.distanceTo(finger) < (state.pinch ? tuning.input.pinchOpen : tuning.input.pinchClose)
  }
  if (m && r) {
    const maxDist = Math.max(m.distanceTo(wrist), r.distanceTo(wrist))
    state.grip = maxDist < wrist.distanceTo(middle) * (state.grip ? 1.33 : 1.13)
  }
  const ray = xr.getPose(input.targetRaySpace, space)
  const result: SourcePose = {
    id: state.id, mode: 'hand', p, q, pressed: state.pinch || state.grip,
    open: !(state.pinch || state.grip), ray: ray ? direction(toRotation(ray.transform.orientation)) : direction(q),
    pinch,
  }
  return result
}

export class XRInputs {
  private sequence = 0
  private state = new WeakMap<XRInputSource, SourceState>()
  private pressing = new Set<XRInputSource>()
  gamepads: Partial<Record<Side, Gamepad>> = {}

  constructor(session: XRSession) {
    const press = (e: XRInputSourceEvent) => this.pressing.add(e.inputSource)
    const release = (e: XRInputSourceEvent) => this.pressing.delete(e.inputSource)
    session.addEventListener('selectstart', press)
    session.addEventListener('selectend', release)
    session.addEventListener('end', () => {
      session.removeEventListener('selectstart', press)
      session.removeEventListener('selectend', release)
      this.pressing.clear()
    }, { once: true })
  }

  sample(frame: XRFrame, space: XRReferenceSpace): Hands {
    const out: Hands = { right: null, left: null }
    this.gamepads = {}
    if (frame.session.visibilityState !== 'visible') return out
    const read = (input: XRInputSource) => {
      const side = input.handedness
      if (side === 'none' || out[side] || input.targetRayMode !== 'tracked-pointer') return
      let state = this.state.get(input)
      if (!state) {
        state = { id: ++this.sequence, pinch: false, grip: false }
        this.state.set(input, state)
      }
      if (input.hand) {
        out[side] = readHand(frame, space, input, state)
        return
      }
      const aim = frame.getPose(input.targetRaySpace, space)
      const grip = input.gripSpace && frame.getPose(input.gripSpace, space)
      if ((!grip && !aim) || (input.gripSpace && !grip)) return
      const { p } = transform((grip || aim)!.transform)
      const q = toRotation((aim || grip)!.transform.orientation)
      const pad = input.gamepad
      const btn = pad?.buttons
      const trigger = Math.max(btn?.[0]?.value ?? 0, side === 'left' ? btn?.[1]?.value ?? 0 : 0)
      state.grip = trigger > (state.grip ? 0.38 : 0.6) || this.pressing.has(input)
      const key = btn?.[5]?.pressed ? 'recenter' : btn?.[4]?.pressed ? 'calibrate' : undefined
      if (key && key !== state.shortcut) out.command = key
      state.shortcut = key
      out[side] = { id: state.id, mode: 'controller', p, q, pressed: state.grip, open: !state.grip, ray: direction(q) }
      if (pad) this.gamepads[side] = pad
    }
    // Choose independently per side. Inactive controllers can still have a
    // valid pose on a table, so never revive them from tracked-only sources.
    const sampleSource = (input: XRInputSource) => {
      try { read(input) } catch (e) {
        // A source removed by the runtime mid-frame behaves like an
        // occlusion. Preserve the opposite hand and let Tracker coast.
        if (!(e instanceof DOMException)) throw e
      }
    }
    for (const input of frame.session.inputSources) sampleSource(input)
    if (!out.right || !out.left) {
      try {
        for (const input of (frame.session as SessionWithTracked).trackedSources ?? []) {
          if (input.hand) sampleSource(input)
        }
      } catch (e) {
        if (!(e instanceof DOMException)) throw e
      }
    }
    return out
  }
}
