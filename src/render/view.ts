import { Group, Scene, Vector3 } from 'three'
import { UP } from '../core/types'
import { localPoint } from '../core/stage'
import type { Result } from '../core/engine'
import { impastoMap, paintMaterial } from './paint'
import { Cauldron } from './potion'
import { wandModel } from './models'
import { WandTrail } from './ribbon'
import { Magic } from './magic'
import { Dance } from './dance'
import { Guide } from './guide'
import { Totems } from './totems'
import { CatPortrait } from './portrait'

export class View {
  readonly scene = new Scene()
  readonly trail = new WandTrail()
  private stage = new Group()
  private map = impastoMap()
  private pot = new Cauldron(this.map)
  private dance = new Dance(this.map)
  private guide = new Guide(this.map)
  private magic = new Magic()
  private cat = new CatPortrait(this.map)
  private tools = new Totems(this.map)
  private material = paintMaterial(this.map)
  private wand = wandModel(this.material)
  private attached = false
  private axis = new Vector3()

  get wandVisible() { return this.wand.visible }

  constructor() {
    this.stage.add(this.pot.root, this.guide.root)
    this.scene.add(this.stage, this.cat.root, this.dance.root, this.wand, this.trail.mesh, this.magic.root, this.tools.root)
  }

  reset() {
    this.attached = false
    this.trail.reset()
    this.guide.reset()
    this.magic.reset()
    this.cat.reset()
  }

  update(out: Result, muted: boolean) {
    const { frame, wand, pot } = out
    this.stage.position.copy(frame.layout.p)
    this.stage.rotation.y = frame.layout.yaw
    this.pot.update(pot, out.act)
    this.cat.update(out)
    this.dance.update(out)
    // At entry a headset can take a moment to supply the first input
    // source. Park a purely visual wand near the pot until it arrives.
    // After attachment, only Tracker may bridge a real occlusion.
    this.wand.visible = !!wand || (!this.attached && frame.layout.kind !== 'desktop')
    if (wand) {
      this.attached = true
      this.wand.position.copy(wand.hand.p)
      if (wand.floating) this.wand.position.y += 0.045 + 0.008 * Math.cos(frame.t * 3.2)
      const delta = this.axis.subVectors(wand.tip, wand.hand.p)
      this.wand.scale.y = delta.length() / 0.31
      this.wand.quaternion.setFromUnitVectors(UP, delta.normalize())
    } else if (this.wand.visible) {
      this.wand.position.copy(localPoint(frame.layout, 0.31, 0.31 + 0.01 * Math.cos(frame.t * 3.2), 0.38))
      this.wand.scale.y = 1
      this.axis.set(-0.15, 0.18, -0.2).normalize().applyAxisAngle(UP, frame.layout.yaw)
      this.wand.quaternion.setFromUnitVectors(UP, this.axis)
    }
    this.trail.draw(out)
    this.guide.update(out)
    this.tools.update(out, muted)
    this.magic.update(out)
  }
}
