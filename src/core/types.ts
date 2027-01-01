import { Quaternion, Vector3 } from 'three'

export type Mode = 'desktop' | 'controller' | 'hand'
export type Side = 'right' | 'left'
export type Spell = 'flick' | 'lift' | 'swirl' | 'slash'
export type Gesture = Spell | 'raise' | 'press' | 'hold'
export type Tool = 'calibrate' | 'recenter' | 'sound' | 'replay'
export type Action = Gesture | Tool | 'calibrated' | 'cancel'
export type SourcePose = {
  mode: Mode
  id: number
  p: Vector3
  q: Quaternion
  pressed: boolean
  open: boolean
  ray?: Vector3
  pinch?: Vector3
}
export type Head = { p: Vector3, q: Quaternion }
export type Placement = { p: Vector3, yaw: number }
export type Layout = Placement & {
  kind: 'table' | 'fallback' | 'desktop'
  origin?: Placement
  wall?: Placement
}
export type Frame = {
  t: number
  musicTime?: number
  head: Head
  layout: Layout
  right: SourcePose | null
  left: SourcePose | null
  command?: Tool | 'cancel'
}
export type Tracked = SourcePose & {
  speed: number
  angular: number
  predicted: boolean
  reliable: boolean
  fresh: boolean
  clicked: boolean
}
export type Wand = {
  hand: Tracked
  tip: Vector3
  axis: Vector3
  normalized: Vector3
  speed: number
  feedbackSpeed: number
  floating: boolean
}
export const UP = new Vector3(0, 1, 0)
export const FRONT = new Vector3(0, 0, -1)
export function direction(q: Quaternion) { return FRONT.clone().applyQuaternion(q) }
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const approach = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt))
