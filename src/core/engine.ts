import { Vector3 } from 'three'
import { FirstAct } from '../act/performance'
import { tuning } from '../config'
import { Tracker } from '../input/tracking'
import { Calibration, Profiles } from './calibration'
import { LeftGestures, RightGestures, observation, rayMiss } from './gestures'
import { danceAt, localPoint, target, toolsAt } from './stage'
import { approach, clamp, type Action, type Frame, type Gesture, type Tool, type Tracked, type Wand } from './types'

export class Potion {
  clock = 0
  energy = 0.39
  heat = 0.19
  lift = 0
  spring = 0
  spin = 0
  stirring = 0
  flashes = 0
  frozen = false
  awakened = false
  last?: Gesture
  private frozenUntil = -Infinity
  private airborne = -Infinity

  update(t: number, dt: number, power: number) {
    this.frozen = t < this.frozenUntil
    if (this.frozen) return
    this.clock += dt
    this.energy = clamp(approach(this.energy, 0.36, 0.12, dt) + power * dt * 1.3, 0.04, 1)
    this.heat = clamp(approach(this.heat, 0.2, 0.073, dt) + power * dt * (power < 0 ? 2 : 0.68))
    this.lift = approach(this.lift, this.clock < this.airborne ? 0.225 : 0, 6.5, dt)
    this.spring = Math.max(0, this.spring - dt / 0.12)
    this.flashes = Math.max(0, this.flashes - dt / 0.12)
    this.stirring = Math.max(0, this.stirring - dt * 0.60)
    this.spin += (0.44 + this.stirring * 5 + this.energy * 0.7) * dt
  }

  respond(gesture: Gesture, t: number) {
    if (gesture === 'hold') {
      if (!this.frozen) this.frozenUntil = t + tuning.gestures.holdDuration
      this.frozen = true
    }
    if (this.frozen) return
    this.last = gesture
    this.spring = this.flashes = 1
    switch (gesture) {
      case 'swirl':
        this.awakened = true
        this.stirring = 1
        this.energy = clamp(this.energy + 0.36)
        this.heat = clamp(this.heat + 0.35)
        break
      case 'lift': this.airborne = this.clock + 0.89; break
      case 'flick': this.energy = clamp(this.energy + 0.18); break
      case 'slash':
        this.heat = Math.min(0.23, this.heat)
        this.stirring = 0.4
        break
      case 'raise': this.energy = clamp(this.energy + 0.15); break
      case 'press':
        this.heat = clamp(this.heat - 0.44)
        this.energy = clamp(this.energy - 0.2, 0.04)
        break
    }
  }
}

export type Result = {
  frame: Frame
  dt: number
  wand: Wand | null
  left: Tracked | null
  power: number
  hover?: Tool
  pot: Potion
  act: FirstAct
  calibration: Calibration
  actions: Action[]
  breakTrail: boolean
}

export function toolUnderWand(frame: Frame, wand: Wand) {
  const icons = toolsAt(frame.layout)
  const desktop = wand.hand.mode === 'desktop'
  const origin = desktop ? frame.head.p : wand.hand.p
  const axis = desktop ? wand.tip.clone().sub(origin).normalize() : wand.axis
  let best = tuning.stage.iconRadius * 1.17
  let hit: Tool | undefined
  for (const name of Object.keys(icons) as Tool[]) {
    const miss = Math.min(rayMiss(origin, axis, icons[name]), icons[name].distanceTo(wand.tip))
    if (miss < best) { hit = name; best = miss }
  }
  return hit
}

export class Engine {
  readonly calibration = new Calibration()
  pot = new Potion()
  readonly act = new FirstAct()
  private right = new Tracker()
  private left = new Tracker()
  private rightGestures = new RightGestures()
  private leftGestures = new LeftGestures()
  private previousTip?: Vector3
  private paintVelocity = new Vector3()
  private deltaTip = new Vector3()
  private previousTime?: number
  private grabbed = false
  private toolLock = -Infinity
  private priorLayout?: Frame['layout']
  private pendingBreak = false
  private aimSince = 0
  private priorTool?: Tool

  constructor(readonly profiles: Profiles) {}

  private resetStrokes() {
    this.previousTip = undefined
    this.paintVelocity.setScalar(0)
    this.rightGestures.reset()
    this.leftGestures.reset()
    this.pendingBreak = true
    this.priorTool = undefined
  }

  private wand(hand: Tracked | null, dt: number): Wand | null {
    if (!hand) {
      this.grabbed = false
      this.previousTip = undefined
      this.paintVelocity.setScalar(0)
      return null
    }
    if (hand.fresh) this.grabbed = false
    const cfg = tuning
    if (hand.mode !== 'hand' || hand.pressed || !hand.open ||
      hand.speed > cfg.input.gripSpeed || hand.angular > 1.0) this.grabbed = true
    const axis = this.profiles.get(hand.mode).applyQuaternion(hand.q)
    const tip = axis.clone().add(hand.p)
    axis.normalize()
    const normalized = hand.p.clone().addScaledVector(axis, cfg.gestures.referenceLength)
    let speed = 0
    if (this.previousTip && hand.reliable && dt > 0 && this.grabbed) {
      this.deltaTip.subVectors(normalized, this.previousTip).divideScalar(dt)
      speed = this.deltaTip.length()
      // Opposite tiny displacements cancel in a vector average. Averaging
      // their magnitudes would turn hand tremor into continuous paint.
      this.paintVelocity.lerp(this.deltaTip, 1 - Math.exp(-dt / cfg.paint.motionTime))
    } else this.paintVelocity.setScalar(0)
    const coherent = this.paintVelocity.length()
    const feedbackSpeed = hand.mode === 'desktop' ? speed :
      coherent < cfg.paint.startSpeed ? 0 : speed * 0.7 + coherent * 0.3
    this.previousTip = hand.reliable ? normalized.clone() : undefined
    return { hand, axis, tip, normalized, speed, feedbackSpeed, floating: !this.grabbed }
  }

  step(frame: Frame): Result {
    const { t, layout } = frame
    const delta = t - (this.previousTime ?? t)
    const dt = clamp(delta, 0, tuning.input.maxFrameGap)
    this.previousTime = t
    const actions: Action[] = []
    const hand = this.right.step(frame.right, t)
    const left = this.left.step(frame.left, t)
    const moved = this.priorLayout && (this.priorLayout.kind !== layout.kind ||
      this.priorLayout.p.distanceToSquared(layout.p) > 1e-6 || this.priorLayout.yaw !== layout.yaw)
    this.priorLayout = layout
    if (moved || delta > tuning.input.maxFrameGap || hand?.fresh || left?.fresh) this.resetStrokes()
    const wand = this.wand(hand, dt)
    const cal = this.calibration
    let pot = this.pot
    const goal = target(layout, pot.lift)
    let hover: Tool | undefined
    let command = frame.command
    const reliable = !!(wand?.hand.reliable && !wand.floating)
    if (reliable && wand) {
      hover = toolUnderWand(frame, wand)
      if (hover !== this.priorTool) this.aimSince = t
      this.priorTool = hover
      // Desktop clicks already carry the exact camera-ray hit. The filtered
      // wand may still be crossing a neighbouring icon in that same frame.
      if (!command && hover && hand?.mode !== 'desktop' && hand?.clicked && t >= this.toolLock) command = hover
    } else {
      this.rightGestures.reset()
      this.priorTool = undefined
    }
    const cast = (g: Gesture) => {
      if (pot.frozen && g === 'hold') return
      if (!(this.act.running && (g === 'lift' || g === 'flick'))) pot.respond(g, t)
      actions.push(g)
    }
    if (!cal.active && !command) {
      const control = this.leftGestures.step(t, left, goal)
      if (control) cast(control)
      if (reliable && wand) {
        const sample = observation(t, wand, layout, frame.head, goal, !pot.awakened)
        if (hover) sample.aimed = true
        if (!sample.aimed && this.act.running) {
          const pair = danceAt(layout)
          const center = localPoint(pair, 0, this.act.raised * 0.24, 0)
          const desktop = wand.hand.mode === 'desktop'
          const origin = desktop ? frame.head.p : wand.hand.p
          const axis = desktop ? wand.tip.clone().sub(origin).normalize() : wand.axis
          sample.aimed = rayMiss(origin, axis, center) < 0.59 || center.distanceTo(wand.tip) < 0.51
        }
        const spell = this.rightGestures.step(sample, !pot.awakened)
        if (spell === 'flick' && hover && t >= this.toolLock && t - this.aimSince > 0.05) command = hover
        else if (spell && !(hover && spell === 'flick')) cast(spell)
      }
    }
    if (command) {
      const inCalibration = cal.active
      if (inCalibration) actions.push(cal.cancel())
      if (command === 'replay' || (!inCalibration && command !== 'cancel')) {
        actions.push(command)
        if (command === 'calibrate') cal.start(frame.head, t, hand)
      }
      this.toolLock = t + 0.32
      this.resetStrokes()
    } else if (cal.active) {
      // Leaving the pointer on its activation icon must not silently
      // overwrite a valid calibration with an off-axis tip.
      const result = cal.update(t, hover && !left?.clicked ? null : wand, left, this.profiles)
      if (result) {
        actions.push(result)
        this.toolLock = t + 0.32
        this.resetStrokes()
      }
    }
    this.act.update(frame.musicTime ?? t, actions, cal.active)
    if (actions.includes('replay')) pot = this.pot = new Potion()
    const power = this.leftGestures.power
    pot.update(t, dt, power)
    const breakTrail = this.pendingBreak || !wand || wand.floating || !hand?.reliable
    this.pendingBreak = false
    return { frame, dt, wand, left, power, hover, pot, act: this.act, calibration: cal, actions, breakTrail }
  }
}
