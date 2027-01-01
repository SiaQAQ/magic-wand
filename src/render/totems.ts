import {
  CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion,
  SRGBColorSpace, Vector3, type DataTexture,
} from 'three'
import { tuning } from '../config'
import type { Result } from '../core/engine'
import { toolsAt } from '../core/stage'
import { UP, type Tool } from '../core/types'
import { PaintArc } from './ribbon'
import { Sculpture, paintMaterial } from './paint'
import { star } from './models'

type Mark = Exclude<Tool, 'replay'> | 'quiet'
const names = ['calibrate', 'recenter', 'sound'] as const

// The icon is painted on a small object in world space. No characters, fonts
// or HTML overlays are needed in the headset.
function medallion(mark: Mark) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const g = canvas.getContext('2d')!
  g.translate(128, 128)
  const circle = (radius: number, x = 0, y = 0, start = 0, end = Math.PI * 2) => {
    g.beginPath()
    g.arc(x, y, radius, start, end)
    g.stroke()
  }
  const path = (...points: number[]) => {
    g.beginPath()
    for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1])
    g.stroke()
  }
  const gem = (x: number, y: number, r: number) => {
    g.beginPath()
    g.moveTo(x, y - r * 1.36)
    g.quadraticCurveTo(x + r * 0.17, y - r * 0.16, x + r, y)
    g.quadraticCurveTo(x + r * 0.17, y + r * 0.16, x, y + 1.36 * r)
    g.quadraticCurveTo(x - r * 0.17, y + r * 0.16, x - r, y)
    g.quadraticCurveTo(x - r * 0.17, y - r * 0.16, x, y - r * 1.36)
    g.fill()
  }
  g.lineJoin = g.lineCap = 'round'
  const bg = g.createRadialGradient(-42, -55, 10, 0, 0, 115)
  bg.addColorStop(0, '#314658')
  bg.addColorStop(0.7, '#132734')
  bg.addColorStop(1, '#221c27')
  const gold = g.createLinearGradient(-51, -96, 27, 105)
  gold.addColorStop(0, '#fff3a4')
  gold.addColorStop(0.48, '#d18b3b')
  gold.addColorStop(0.74, '#8e4a1f')
  gold.addColorStop(1, '#f4c778')
  g.strokeStyle = '#482c1d'
  g.lineWidth = 6
  circle(101)
  g.fillStyle = bg
  g.fill()
  g.strokeStyle = gold
  g.lineWidth = 8
  circle(98)
  g.strokeStyle = '#fddb89'
  g.lineWidth = 2
  circle(89, 0, 0, -2.94, 1.25)
  circle(89, 0, 0, 1.9, 2.92)
  g.fillStyle = '#ffdb87'
  gem(0, -101, 15)
  gem(0, 101, 11)
  gem(99, 0, 7)
  gem(-99, 0, 7)
  g.strokeStyle = '#ffdf95'
  g.lineWidth = 10
  if (mark === 'calibrate') {
    g.lineWidth = 7
    circle(39, 13, -11, 3.1, 8.12)
    path(13, -69, 13, -43)
    path(45, -11, 71, -11)
    g.lineWidth = 14
    path(-50, 54, -3, 5)
    g.fillStyle = '#fff4bd'
    gem(13, -11, 20)
    g.strokeStyle = '#b56936'
    g.lineWidth = 5
    path(-40, 35, -31, 44)
  } else if (mark === 'recenter') {
    for (let i = 0; i < 4; ++i) {
      circle(45, 0, 0, 0.26, 1.31)
      path(40, 0, 65, 0)
      g.rotate(Math.PI / 2)
    }
    g.fillStyle = '#fff4b7'
    g.rotate(Math.PI / 5)
    g.beginPath()
    g.moveTo(0, -33)
    g.lineTo(-21, 21)
    g.lineTo(0, 12)
    g.lineTo(21, 21)
    g.fill()
  } else {
    path(-54, -15, -32, -15, -5, -42, -5, 42, -32, 15, -54, 15, -54, -15)
    g.fill()
    if (mark === 'sound') {
      circle(32, -3, 0, -0.78, 0.78)
      circle(58, -3, 0, -0.78, 0.78)
    } else {
      path(21, -16, 51, 16)
      path(21, 16, 51, -16)
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function scoreScroll(map: DataTexture) {
  const page = new PlaneGeometry(0.081, 0.081, 10, 10)
  const pos = page.getAttribute('position')
  for (let i=0; i<pos.count; ++i) {
    const x = pos.getX(i), y = pos.getY(i)
    pos.setZ(i, 2.8*y*y - 0.73*x*x)
  }
  page.computeVertexNormals()
  const parchment = new Sculpture().add(page, 'ivoryPaper')
  for (const sign of [-1, 1]) {
    const y = sign*0.04
    parchment.curl([[-0.047,y,0.004],[0,y,0.005],[0.047,y,0.004]],0.008,'bronze',9,10)
    parchment.curl([[-0.041,y,0.004],[0,y,0.005],[0.041,y,0.004]],0.0083,'ivoryPaper',9,10)
    for (const x of [-0.047,0.047]) parchment.bead([x,y,0.004],[0.005,0.01,0.01],'gold',0,8)
    parchment.curl([[0.037*sign,-0.032,0.004],[0.037*sign,0,0.001],[0.037*sign,0.032,0.004]],
      0.0013,'bronze',8,5)
  }
  // An engraved pair of quavers. It also reads in a very small stereo view.
  for (const y of [-0.017,-0.01,-0.003]) {
    parchment.curl([[-0.031,y,0.002],[0,y+0.002,0.002],[0.031,y+0.006,0.002]],0.00066,'bronze',8,4)
  }
  for (const x of [-0.012,0.018]) {
    const y = -0.013 + 0.27*x
    parchment.curl([[x,y,0.005],[x,y+0.013,0.005],[x,y+0.034,0.005]],0.0025,'velvet',6,6)
    parchment.bead([x-0.007,y,0.006],[0.011,0.0072,0.0028],'velvet',0.35,9)
  }
  parchment.curl([[-0.013,0.017,0.005],[0,0.020,0.005],[0.019,0.025,0.005]],0.0042,'velvet',9,6)
  return parchment.mesh(paintMaterial(map))
}

export class Totems {
  root = new Group()
  private icons = {
    calibrate: medallion('calibrate'), recenter: medallion('recenter'), sound: medallion('sound'), quiet: medallion('quiet'),
  }
  private objects = names.map(name => new Mesh(new PlaneGeometry(1, 1),
    new MeshBasicMaterial({ map: this.icons[name], transparent: true, depthWrite: false, side: DoubleSide })))
  private scroll
  private cal = new Group()
  private outer = new PaintArc('gold', 66)
  private progress = new PaintArc('gold', 60)
  private star
  private hint
  private localEye = new Vector3()
  private inverse = new Quaternion()

  constructor(map: DataTexture) {
    for (const mesh of this.objects) {
      this.root.add(mesh)
      mesh.renderOrder = 4
    }
    this.scroll = scoreScroll(map)
    this.root.add(this.scroll)
    const p = paintMaterial(map)
    this.star = new Sculpture().add(star(0.0085), 'ivory').mesh(p)
    this.hint = new Sculpture().curl([[0, -0.075, 0], [0.002, -0.022, 0], [0, 0, 0]], 0.0026, 'wood', 8)
      .bead([0, 0, 0], [0.004, 0.006, 0.004], 'ivory')
      .hoop([0, -0.051, 0], 0.0037, 0.0016, 'gold', true, 12).mesh(p)
    this.hint.rotation.z = Math.PI * 0.26
    this.cal.add(this.star, this.hint, this.outer.mesh, this.progress.mesh)
    this.root.add(this.cal)
  }

  update(out: Result, muted: boolean) {
    const { frame, hover, calibration } = out
    const points = toolsAt(frame.layout)
    const t = frame.t
    for (let i = 0; i < names.length; ++i) {
      const obj = this.objects[i], key = names[i]
      const over = hover === key
      obj.position.copy(points[key])
      obj.position.y += Math.sin(t * 1.76 + 0.72 * i) * 0.004
      obj.quaternion.copy(frame.head.q)
      obj.scale.setScalar(tuning.stage.iconRadius * (over ? 2.34 : 1.96))
      obj.material.map = key === 'sound' && muted ? this.icons.quiet : this.icons[key]
      obj.material.opacity = calibration.active && i !== 0 ? 0.3 : over ? 1 : 0.92
      obj.material.color.setScalar(over ? 1.56 : 1)
    }
    const focus = hover === 'replay'
    const applause = out.act.phase === 'bow'
    this.scroll.position.copy(points.replay)
    this.scroll.position.y += 0.006 * Math.cos(out.act.pulse * Math.PI)
    this.scroll.quaternion.copy(frame.head.q)
    this.scroll.rotateZ(-0.174 + 0.064 * Math.sin(out.act.pulse * 2.094))
    this.scroll.scale.setScalar(focus ? 1.24 : applause ? 1.08+out.act.pulseStrength*0.18 : 1)
    this.scroll.material.uniforms.uFlash.value = focus ? 0.57 : applause ? 0.45*out.act.pulseStrength : 0
    this.cal.visible = calibration.active
    if (!calibration.active) return
    this.cal.position.copy(calibration.center)
    this.cal.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), frame.head.p.clone().sub(calibration.center).normalize())
    this.localEye.copy(frame.head.p).sub(calibration.center).applyQuaternion(this.inverse.copy(this.cal.quaternion).invert())
    const r = 0.056 + Math.cos(t * 5) * 0.002
    this.outer.draw(this.localEye, 0.0062, (u, p) => {
      const a = u * 6.274 + t
      p.set(r * Math.cos(a), r * Math.sin(a), 0)
    }, 0.12)
    this.progress.mesh.visible = calibration.progress > 0.01
    if (this.progress.mesh.visible) this.progress.draw(this.localEye, 0.0095, (u, p) => {
      const a = u * 6.28 * calibration.progress
      p.set((r + 0.013) * Math.sin(a), (r + 0.013) * Math.cos(a), 0.001)
    }, 0.12)
    const approach = 1 - Math.min(1, ((t - calibration.started) % 1.36) * 1.4)
    this.hint.position.set(0.046 * approach, -0.046 * approach, 0.002)
    this.hint.visible = calibration.progress < 0.36
    this.star.scale.setScalar(1 + 0.27 * Math.sin(t * 6))
    this.star.quaternion.setFromAxisAngle(UP, 0.17)
  }
}
