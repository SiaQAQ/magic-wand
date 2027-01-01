import {
  Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial,
  NormalBlending, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3,
} from 'three'
import { palette, tuning } from '../config'
import type { Result } from '../core/engine'
import { danceAt, localPoint, target } from '../core/stage'
import { UP, clamp, type Action } from '../core/types'
import { star } from './models'
import { seeded } from './paint'
import { PaintArc } from './ribbon'
import { brushMaps } from './art'

const tones = {
  gold: [palette.light, palette.gold, '#ffefc2', '#de8525'],
  mint: ['#7df6ca', palette.mint, '#d7ffd8', '#1dbeaf'],
  violet: [palette.violet, '#edccff', '#7a47f6', '#d2adff'],
  amber: [palette.danger, palette.ember, '#ffc24c', '#ec6129'],
}
type Hue = keyof typeof tones
const colorOf: Partial<Record<Action, Hue>> = {
  flick: 'gold', lift: 'mint', swirl: 'mint', slash: 'amber', raise: 'violet', press: 'violet',
  hold: 'violet', calibrated: 'gold', recenter: 'gold',
}
class Fleck {
  position = new Vector3()
  velocity = new Vector3()
  age = Infinity
  duration = 1
  size = 0.006
  tile = 0
  color = new Color()
  gravity = 0
  spin = 0
}

function paintSpecks(count: number) {
  const plane = new PlaneGeometry(2.7, 2.7)
  plane.setAttribute('tile', new InstancedBufferAttribute(new Float32Array(count), 1))
  const mat = new ShaderMaterial({
    side: DoubleSide, blending: NormalBlending, uniforms: { ...brushMaps },
    vertexShader: `
      attribute float tile;
      varying vec2 vUV;
      varying vec3 vTint;
      varying float vTile;
      void main(){
        vTint = instanceColor;
        vTile = tile;
        vUV = uv;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform bool uBrushReady;
      uniform sampler2D uBrush;
      varying vec2 vUV;
      varying vec3 vTint;
      varying float vTile;
      void main(){
        float shade = 1.;
        if (uBrushReady) {
          vec4 c = texture2D(uBrush,vec2(vUV.x+vTile,vUV.y)*.25);
          if (c.a < .34) discard;
          shade = .67+c.r*.38;
        } else {
          vec2 uv0 = abs(vUV-.5)*2.;
          if(vTile == 2. ? dot(sqrt(uv0),vec2(1.))>.98 : length(uv0)>.67) discard;
        }
        gl_FragColor=vec4(vTint*shade,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new InstancedMesh(plane, mat, count)
  mesh.frustumCulled = false
  return mesh
}

export class Magic {
  readonly root = new Group()
  private random = seeded(53009)
  private count = tuning.paint.flecks
  private pool = Array.from({ length: this.count }, () => new Fleck())
  private cursor = 0
  private dummy = new Object3D()
  private flecks = paintSpecks(this.count)
  private tip = new Mesh(star(0.009), new MeshBasicMaterial({ color: '#fff2a1', side: DoubleSide }))
  private palm = [new PaintArc('violet', 40), new PaintArc('violet', 24), new PaintArc('violet', 17)]
  private accent = new Mesh(star(0.012), new MeshBasicMaterial({ color: '#ebc4ff', side: DoubleSide }))
  private hand = new Group()
  private pressHint = new PaintArc('violet', 48)
  private fingerMat = new MeshBasicMaterial({ color: '#bc83ff', transparent: true, opacity: 0.45, depthWrite: false })
  private prevTip?: Vector3
  private nextAmbient = 0
  private stepDistance = 0
  private accentBeat = -1
  private bowed = false

  constructor() {
    this.root.add(this.flecks, this.tip, this.accent, this.hand, this.pressHint.mesh)
    for (const arc of this.palm) this.root.add(arc.mesh)
    const sphere = new SphereGeometry(1, 10, 7)
    const add = (x: number, z: number, rx: number, rz: number, angle: number) => {
      const joint = new Mesh(sphere, this.fingerMat)
      joint.scale.set(rx, 0.012, rz)
      joint.position.set(x, 0, z)
      joint.rotation.y = angle
      this.hand.add(joint)
    }
    add(0, 0, 0.045, 0.054, 0)
    add(0.051, -0.02, 0.012, 0.037, -0.7)
    for (let i = 0; i < 4; ++i) add((i - 1.5) * 0.021, i ? -0.067 : -0.059, 0.0097, i === 2 ? 0.047 : 0.038, (1.5 - i) * 0.113)
  }

  reset() {
    this.random = seeded(53009)
    this.cursor = 0
    this.accentBeat = -1
    this.bowed = false
    this.prevTip = undefined
    this.nextAmbient = this.stepDistance = 0
    for (const p of this.pool) p.age = Infinity
  }

  private sprinkle(origin: Vector3, n: number, tone: Hue, force: number, size: number, spread = 0.002) {
    const rng = this.random
    for (let i = 0; i < n; ++i) {
      const p = this.pool[this.cursor++ % this.count]
      const a = rng() * Math.PI * 2
      const r = spread * rng()
      p.position.copy(origin).addScaledVector(p.velocity.set(Math.cos(a), rng() - 0.45, Math.sin(a)), r)
      p.velocity.set(Math.cos(a) * (0.32 + rng() * 0.64), 0.19 + rng() * 1.11, Math.sin(a)).multiplyScalar(force)
      p.age = 0
      p.gravity = force > 0.25 ? 1.26 : 0.17
      p.duration = (0.34 + 0.69 * rng()) * (force < 0.25 ? 0.78 : 1)
      p.size = size * (0.52 + rng() * 0.87)
      p.tile = rng() < 0.36 ? 2 : (i % 5 === 3 ? 1 : (tone === 'gold' && i % 2 === 0 ? 3 : 0))
      p.color.set(tones[tone][Math.floor(rng() * 4)])
      p.spin = rng() * Math.PI * 2
    }
  }

  update(out: Result) {
    const { frame, pot, act, wand, actions, left, dt, calibration } = out
    const t = frame.t, eye = frame.head.p
    const goal = target(frame.layout, pot.lift)
    this.tip.visible = !!wand && !wand.floating
    if (wand) {
      this.tip.position.copy(wand.tip)
      this.tip.quaternion.copy(frame.head.q)
      this.tip.scale.setScalar(0.64 + 0.21 * Math.sin(t * 7.3) + clamp(wand.feedbackSpeed * 0.55) * 0.86)
      if (!out.breakTrail && this.prevTip && !calibration.active && wand.feedbackSpeed > 0.092) {
        this.stepDistance += wand.tip.distanceTo(this.prevTip)
        if (this.stepDistance > 0.018) {
          this.sprinkle(wand.tip, Math.min(4, Math.floor(this.stepDistance / 0.018)), 'gold', 0.093, 0.0039, 0.008)
          this.stepDistance = 0
        }
      } else this.stepDistance = 0
      this.prevTip = out.breakTrail ? undefined : wand.tip.clone()
    }
    const dancing = act.phase === 'waltz'
    if (dancing && this.accentBeat !== Math.floor(act.beats)) {
      this.accentBeat = Math.floor(act.beats)
      const down = this.accentBeat%3 === 0
      this.sprinkle(localPoint(danceAt(frame.layout), down ? 0.17 : -0.19, 0.071, 0.035),
        down ? 9 : 5, 'mint', 0.241, 0.0068, 0.155)
    }
    if (act.phase === 'bow' && !this.bowed) {
      this.bowed = true
      this.sprinkle(goal, 38,'gold',0.61,0.012,0.184)
      this.sprinkle(localPoint(danceAt(frame.layout),0,0.19,0.026), 68,'gold',0.56,0.012,0.356)
    }
    for (const a of actions) {
      const hue = colorOf[a]
      if (!hue) continue
      if (a === 'calibrated') this.sprinkle(calibration.center, 30, hue, 0.216, 0.006)
      else if (dancing && (a === 'lift' || a === 'flick')) {
        const perfect = a === 'flick' && act.lastHit === act.now
        if (a === 'lift' || perfect) {
          this.sprinkle(localPoint(danceAt(frame.layout), perfect ? 0.163*(act.lastPerfect%3-1) : 0,
            perfect ? -0.07 : 0.08,0.208),perfect ? 42 : 54,hue, 0.58,0.011,perfect ? 0.07 : 0.31)
        }
        if (wand) this.sprinkle(wand.tip, perfect ? 25 : 8, hue, 0.195, 0.006)
      } else {
        this.sprinkle(goal, a === 'swirl' ? 42 : 22, hue, 0.44, 0.012, 0.142)
        if (a === 'flick' && wand) this.sprinkle(wand.tip, 22, hue, 0.195, 0.006)
      }
    }
    if (!pot.frozen && !calibration.active && t > this.nextAmbient) {
      this.nextAmbient = t + (pot.awakened ? 0.111 : 0.057)
      goal.y += 0.119
      this.sprinkle(goal, 2, pot.awakened ? 'mint' : 'gold', 0.112, 0.0064, 0.245)
    }
    const show = !!left && !calibration.active
    this.accent.visible = show
    for (const arc of this.palm) arc.mesh.visible = show
    if (show) {
      const energy = Math.abs(out.power) + (pot.frozen ? 0.45 : 0)
      const r = (left.mode === 'desktop' ? 0.075 : 0.082) * (1 + 0.24 * energy)
      this.accent.position.copy(left.p)
      this.accent.position.y += (left.mode === 'desktop' ? 0.032 : 0.047) + 0.007 * Math.cos(t * 4)
      this.accent.quaternion.copy(frame.head.q)
      this.accent.scale.setScalar(0.77 + 0.31 * Math.cos(t * 3.8) + energy * 0.4)
      const side = new Vector3(1, 0, 0).applyAxisAngle(UP, frame.layout.yaw)
      const depth = side.clone().cross(UP)
      for (let i = 0; i < this.palm.length; i++) {
        const arc = this.palm[i], radius = r * (i === 0 ? 1 : i === 1 ? 0.81 : 1.18)
        const span = i === 0 ? 5.38 : i === 1 ? 3.95 : 2.2
        arc.draw(eye, (i === 0 ? 0.032 : 0.017) * (0.92 + energy * 0.42), (u, p) => {
          const a = t * (i === 1 ? 1.98 : -1.7) + u * span + i * 2
          p.copy(left.p).addScaledVector(side, Math.cos(a) * radius).addScaledVector(depth, Math.sin(a) * radius)
          p.y += 0.014 + i * 0.006 + u * 0.014 * energy - 0.009 * Math.sin(a * 2)
        })
      }
      if (energy > 0.35 && this.random() < dt * 30) this.sprinkle(left.p, 1, 'violet', 0.136, 0.0058, r)
    }
    this.pressHint.mesh.visible = this.hand.visible = pot.heat > 0.72 && !pot.frozen && !calibration.active
    if (this.hand.visible) {
      const down = (t * 0.86) % 1
      this.hand.position.copy(localPoint(frame.layout, -0.183, 0.668 + pot.lift - 0.162 * down, 0.146))
      this.hand.rotation.set(0.54, frame.layout.yaw - 0.25, 0,'YXZ')
      this.hand.scale.setScalar(1.2)
      this.fingerMat.opacity = 0.67 * Math.sin(Math.PI * down)
      const r = 0.132 - down * 0.055
      this.pressHint.draw(eye,0.028*Math.sin(Math.PI*down), (u,p)=>{
        const a = u*6.28 + down*5
        p.set(Math.cos(a)*r,-0.062, Math.sin(a)*r).add(this.hand.position)
      })
    }

    let active = 0
    const d = this.dummy
    const tile = this.flecks.geometry.getAttribute('tile')
    for (const p of this.pool) {
      if (p.age >= p.duration) continue
      p.age += dt
      p.velocity.y -= dt * p.gravity
      p.position.addScaledVector(p.velocity, dt)
      const k = clamp(p.age / p.duration)
      const size = p.size * (1 - k * k)
      d.position.copy(p.position)
      d.quaternion.copy(frame.head.q)
      if (p.tile === 2) {
        d.scale.setScalar(size * (1.11 + 0.32 * Math.sin(19 * k)))
        d.rotateZ(0.25 * Math.sin(p.spin + 7 * k))
      } else {
        if (p.tile === 1) d.scale.setScalar(size * 2.27)
        else d.scale.set(size * 0.61, size * 1.24, size * 0.35)
        d.rotateZ(p.spin + 3 * k)
      }
      d.updateMatrix()
      tile.setX(active, p.tile)
      this.flecks.setMatrixAt(active, d.matrix)
      this.flecks.setColorAt(active++, p.color)
    }
    this.flecks.count = active
    this.flecks.visible = active > 0
    tile.needsUpdate = this.flecks.instanceMatrix.needsUpdate = true
    if (this.flecks.instanceColor) this.flecks.instanceColor.needsUpdate = true
  }
}
