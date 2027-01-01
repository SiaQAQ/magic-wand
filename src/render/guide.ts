import {
  Color, DoubleSide, Group, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3, type DataTexture,
} from 'three'
import { danceAt, localPoint, toolsAt } from '../core/stage'
import { DURATION } from '../act/performance'
import { UP, clamp } from '../core/types'
import type { Result } from '../core/engine'
import { Sculpture, paintMaterial } from './paint'
import { PaintArc } from './ribbon'
import { star } from './models'
import { tuning } from '../config'

function wing(side: number, map: DataTexture) {
  const shape = new Shape()
  shape.moveTo(0, 0)
  shape.bezierCurveTo(0.01, 0.035, 0.039, 0.045, 0.055, 0.048)
  shape.bezierCurveTo(0.052, 0.02, 0.049, 0.006, 0.028, -0.002)
  shape.bezierCurveTo(0.055, -0.017, 0.032, -0.045, 0.018, -0.03)
  shape.quadraticCurveTo(0.007, -0.02, 0, 0)
  const base = new ShapeGeometry(shape, 8)
  const uv = base.getAttribute('uv')
  for (let i = 0; i < uv.count; ++i) uv.setXY(i, uv.getX(i) * 7.5, uv.getY(i) * 7.5)
  const sculpture = new Sculpture().add(base, 'ivory')
  sculpture.curl([[0, 0, 0.001], [0.026, 0.022, 0.001], [0.054, 0.047, 0.001]], 0.0017, 'gold', 8, 5)
    .curl([[0, 0, 0.001], [0.017, 0.008, 0.001], [0.041, 0.011, 0.001]], 0.0013, 'bronze', 8, 5)
    .curl([[0.004, 0, 0.001], [0.018, -0.01, 0.001], [0.028, -0.031, 0.001]], 0.0013, 'gold', 8, 5)
    .bead([0.034, 0.024, 0.001], [0.0047, 0.006, 0.0021], 'gold', -0.5, 7)
    .bead([0.024, -0.018, 0.001], [0.003, 0.004, 0.002], 'ivory', -0.5, 7)
  const mesh = sculpture.mesh(paintMaterial(map))
  mesh.scale.x = side
  return mesh
}

const temp = new Vector3()
export class Guide {
  root = new Group()
  private butterfly = new Group()
  private body
  private left
  private right
  private ring = new PaintArc('gold')
  private wisps = [new PaintArc('gold', 26), new PaintArc('gold', 24), new PaintArc('gold', 19)]
  private floor = [new PaintArc('gold'), new PaintArc('gold')]
  private spell = { lift: new PaintArc('mint'), slash: new PaintArc('amber'), hold: new PaintArc('violet'),
    raise: new PaintArc('violet'), press: new PaintArc('violet') }
  private cast?: keyof typeof this.spell
  private castTime = -Infinity
  private origin?: number
  private ascent = [new PaintArc('mint', 36), new PaintArc('mint', 25)]
  private departure?: Vector3
  private destination = new Vector3()
  private eye = new Vector3()
  private aimSpark = new Mesh(star(0.013), new MeshBasicMaterial({
    side: DoubleSide, color: new Color('#ffe49a'),
  }))

  constructor(map: DataTexture) {
    this.left = wing(-1, map)
    this.right = wing(1, map)
    this.body = new Sculpture().bead([0, -0.003, 0.003], [0.004, 0.017, 0.004], 'gold')
      .bead([0, 0.012, 0.002], [0.0046, 0.0058, 0.004], 'ivory')
      .curl([[0, 0.012, 0], [0.003, 0.021, 0], [0.01, 0.029, 0]], 0.00094, 'gold', 6, 4)
      .curl([[0, 0.012, 0], [-0.003, 0.021, 0], [-0.01, 0.029, 0]], 0.00094, 'gold', 6, 4)
      .mesh(paintMaterial(map))
    this.butterfly.add(this.left, this.right, this.body)
    this.root.add(this.butterfly, this.ring.mesh, this.aimSpark)
    for (const arc of [...this.wisps, ...this.floor, ...this.ascent, ...Object.values(this.spell)]) this.root.add(arc.mesh)
  }

  reset() {
    this.origin = undefined
    this.departure = undefined
    this.cast = undefined
  }

  private lead({ act, frame, calibration }: Result) {
    for (const arc of this.ascent) arc.mesh.visible = false
    if (act.phase === 'waiting' || calibration.active) return
    const stage = frame.layout, t = act.now
    const bow = act.phase === 'bow'
    const fade = bow ? clamp((act.now-act.start-DURATION-0.18)/0.48) :
      act.phase === 'lift' ? 1 : 1-clamp((t-act.liftAt)/0.57)
    this.butterfly.visible = this.aimSpark.visible = fade > 0
    if (!this.butterfly.visible) return
    this.departure ??= this.butterfly.position.clone()
    const pair = danceAt(stage)
    const center = this.destination.copy(bow ? toolsAt(stage).replay : localPoint(pair,-0.052,0,0.12))
      .sub(stage.p).applyAxisAngle(UP,-stage.yaw)
    const draw = (u: number, p: Vector3, offset = 0) => {
      p.set(0.048*Math.sin(5.3*u)-0.011+offset, -0.162+0.535*u, 0.079*Math.sin(Math.PI*u))
        .applyAxisAngle(UP,pair.yaw-stage.yaw).add(center)
    }
    const progress = clamp(act.elapsed/1.12)
    const flight = progress*progress*(3-2*progress)
    const cycle = Math.max(0,act.pulse-1.8)%3 / 3
    const u = clamp(cycle*1.52)
    const path = u*u*(3-2*u) - clamp((cycle-0.72)/0.28)
    const at = this.butterfly.position
    if (bow) {
      at.copy(center)
      at.y += 0.067 + 0.028*Math.sin(t*4.8)
      at.x += -0.078 + 0.027*Math.cos(t*3.1)
      at.z += 0.05
    } else {
      draw(path, at)
      at.lerp(this.departure,1-flight)
      at.y += 0.208*Math.sin(Math.PI*flight) + (1-fade)*0.188
      at.z += 0.053*Math.sin(Math.PI*flight)
      if (flight > 0.87) for (let i=0; i<this.ascent.length; ++i) {
        const extent = Math.min(1,0.24+u) * clamp((flight-0.87)/0.13)
        const width = (i ? 0.021 : 0.062) * fade*(1-clamp((cycle-0.72)*3.58))
        this.ascent[i].draw(this.eye,width,(v,p)=>draw(v*extent,p, i ? 0.021 + 0.01*Math.sin(v*8) : 0))
      }
    }
    this.butterfly.rotation.set(Math.sin(t*4)*0.27, pair.yaw-stage.yaw, 0.4*Math.cos(t*4.4))
    this.butterfly.scale.setScalar(fade*(bow ? 0.74 : 1))
    this.left.rotation.y = Math.sin(t*21)*0.89
    this.right.rotation.y = -this.left.rotation.y
    this.aimSpark.position.copy(at)
    this.aimSpark.position.y -= 0.016
    this.aimSpark.position.z += 0.009
    this.aimSpark.scale.setScalar(fade*(0.84+Math.cos(t*10)*0.2))
  }

  update(out: Result) {
    const { frame, pot, calibration } = out
    this.eye.copy(frame.head.p).sub(frame.layout.p).applyAxisAngle(temp.set(0, 1, 0), -frame.layout.yaw)
    this.origin ??= pot.clock
    const age = pot.clock - this.origin
    const lift = pot.lift
    const t = pot.clock
    const a = 0.32 - (t % 2.15) * 2.9224
    const arrival = clamp(age / 0.82)
    const circle = (angle: number, p: Vector3, radius = 0.186) => {
      p.set(radius * Math.cos(angle), 0.536 + lift - Math.sin(angle) * radius * 0.435, Math.sin(angle) * radius * 0.79)
    }
    const visible = !calibration.active && out.act.phase === 'waiting' && !pot.frozen
    this.butterfly.visible = this.aimSpark.visible = visible
    if (visible) {
      this.butterfly.scale.setScalar(1)
      circle(a, this.butterfly.position)
      this.butterfly.position.addScaledVector(temp.set(-0.49, 0.17, 0.13), (1 - arrival) ** 2)
      this.butterfly.position.y += 0.022 + Math.cos(t * 7.8) * 0.012
      this.butterfly.rotation.set(Math.sin(a) * 0.29, -Math.cos(a) * 0.37, Math.sin(a) * 0.53)
      this.left.rotation.y = Math.sin(t * 21) * 0.89
      this.right.rotation.y = -this.left.rotation.y
      this.aimSpark.position.copy(this.butterfly.position)
      this.aimSpark.position.y -= 0.016
      this.aimSpark.position.z += 0.009
      this.aimSpark.scale.setScalar(0.82 + Math.cos(t * 10) * 0.2)
    }
    this.lead(out)
    this.ring.mesh.visible = visible && arrival > 0.58
    if (this.ring.mesh.visible) {
      const span = 5.23 * clamp((age - 0.46) / 0.81)
      this.ring.draw(this.eye, 0.045 + Math.sin(t * 3) * 0.004, (u, p) => circle(a + u * span, p))
    }
    for (let i = 0; i < this.wisps.length; ++i) {
      const arc = this.wisps[i]
      arc.mesh.visible = visible && arrival > 0.8
      if (arc.mesh.visible) {
        arc.draw(this.eye, i === 1 ? 0.011 : 0.019, (u, p) => {
          circle(a + 0.24 + i * 2 + u * (1.3 + i * 0.17), p, 0.183 + Math.cos(i * 3) * 0.023)
          p.y += Math.sin(i * 2) * 0.013 + 0.006 * Math.cos(u * 6)
        })
      }
    }
    const noDesk = frame.layout.kind === 'fallback'
    for (let i = 0; i < this.floor.length; ++i) {
      const arc = this.floor[i]
      arc.mesh.visible = noDesk
      if (noDesk) {
        arc.draw(this.eye, i ? 0.005 : 0.011, (u, p) => {
          const angle = u * 6.25 + t * (i ? -0.61 : 0.57)
          p.set(Math.cos(angle) * (0.25 + i * 0.025), 0.003, Math.sin(angle) * (0.25 + i * 0.025))
        }, 0.13)
      }
    }
    for (const event of out.actions) if (event in this.spell && !(out.act.running && event === 'lift')) {
      this.cast = event as keyof typeof this.spell
      this.castTime = frame.t
    }
    for (const arc of Object.values(this.spell)) arc.mesh.visible = false
    const key = this.cast
    if (!key || calibration.active) return
    const duration = key === 'slash' ? 0.41 : key === 'hold' ? tuning.gestures.holdDuration : 0.88
    const v = (frame.t - this.castTime) / duration
    if (v >= 1 || v < 0) return
    const width = (key === 'slash' ? 0.046 : 0.023) * Math.pow(1 - v, 0.41)
    this.spell[key].draw(this.eye, width, (u, p) => {
      if (key === 'slash') {
        p.set((u - 0.5) * 0.91, lift + 0.37 + v * 0.05 + 0.058 * Math.cos(u * Math.PI),
          0.26 * Math.sin(u * Math.PI) - v * 0.25)
      } else {
        const angle = u * 6.21 + 7 * v
        const y = key === 'hold' ? 0.18 + u * 0.23 : key === 'press' ? 0.56 - 0.38 * v : 0.04 + 0.41 * v + u * 0.076
        const r = key === 'hold' ? 0.275 : 0.202 + 0.103 * (key === 'press' ? 1 - v : v)
        p.set(Math.cos(angle) * r, lift + y, Math.sin(angle) * r)
      }
    })
  }
}
