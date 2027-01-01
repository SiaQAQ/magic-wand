import { PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three'
import { tuning } from '../config'
import { FRONT, type Frame, type Layout, type SourcePose } from '../core/types'
import type { Profiles } from '../core/calibration'
import { target, toolsAt } from '../core/stage'
import { rayMiss } from '../core/gestures'

export const desktopStage: Layout = { p: new Vector3(0, 0.78, -1.29), yaw: 0, kind: 'desktop' }

export function placeDesktop(camera: PerspectiveCamera, width: number, height: number) {
  camera.aspect = width / height
  camera.fov = Math.max(48, 2 * Math.atan(0.754 / camera.aspect) * 180 / Math.PI)
  camera.position.set(0, 1.44, 0)
  camera.lookAt(0, 1.23, -1.29)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

export class Desktop {
  private mouse = new Vector2()
  private leftY = 1.145
  private keys = new Set<string>()
  private lastT = 0
  private down = false
  private tap = false
  private hold = false
  private command?: Frame['command']
  private lastPointer = false

  constructor(canvas: HTMLCanvasElement, private camera: PerspectiveCamera) {
    const point = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      this.mouse.set((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2)
      this.lastPointer = true
    }
    canvas.addEventListener('pointermove', point)
    canvas.addEventListener('pointerdown', e => {
      point(e)
      this.down = this.tap = true
      canvas.setPointerCapture(e.pointerId)
      const aim = this.viewRay().normalize()
      const icons = toolsAt(desktopStage)
      for (const action of Object.keys(icons) as (keyof typeof icons)[]) {
        if (rayMiss(this.camera.position, aim, icons[action]) < tuning.stage.iconRadius * 1.12) {
          this.command = action
        }
      }
    })
    canvas.addEventListener('lostpointercapture', () => { this.down = false })
    window.addEventListener('blur', () => this.reset())
    window.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return
      if (['KeyW', 'KeyS', 'Space', 'KeyC', 'KeyR', 'KeyP', 'Escape', 'KeyM'].includes(e.code)) {
        e.preventDefault()
        if (e.repeat) return
        this.keys.add(e.code)
        if (e.code === 'Space') this.hold = true
        if (e.code === 'KeyC') this.command = 'calibrate'
        if (e.code === 'KeyP') this.command = 'replay'
        if (e.code === 'KeyR') this.command = 'recenter'
        if (e.code === 'Escape') this.command = 'cancel'
        if (e.code === 'KeyM') this.command = 'sound'
      }
    })
    window.addEventListener('keyup', e => this.keys.delete(e.code))
  }

  private viewRay() {
    const tan = Math.tan(this.camera.fov * Math.PI / 360)
    return new Vector3(this.mouse.x * tan * this.camera.aspect, this.mouse.y * tan, -1)
      .applyQuaternion(this.camera.quaternion)
  }

  reset() {
    this.keys.clear()
    this.hold = this.down = this.tap = this.lastPointer = false
    this.command = undefined
  }

  sample(t: number, profiles: Profiles): Frame {
    const cam = this.camera
    if (!this.lastPointer || this.command === 'recenter') {
      // Keep the parked wand clear of the world-space scroll on square
      // windows and ultrawide desktops. Screen coordinates vary with FOV.
      const tan = Math.tan(cam.fov * Math.PI / 360)
      this.mouse.set(0.187 / (tan * cam.aspect), 0.078 / tan)
    }
    const h = Math.min(0.07, Math.max(0, t - this.lastT))
    this.lastT = t
    const vertical = +this.keys.has('KeyW') - +this.keys.has('KeyS')
    this.leftY = Math.max(1.06, Math.min(1.405, this.leftY + h * vertical * 0.445))
    const head = { p: cam.position.clone(), q: cam.quaternion.clone() }
    const tip = this.viewRay().multiplyScalar(tuning.calibration.distance).add(head.p)
    const axis = new Vector3(-0.74 + this.mouse.x * 0.38, 0.59 + this.mouse.y * 0.22, -0.59)
      .normalize().applyQuaternion(head.q)
    const q = new Quaternion().setFromUnitVectors(FRONT, axis)
    const p = tip.clone().sub(profiles.get('desktop').applyQuaternion(q))
    const right: SourcePose = { mode: 'desktop', id: 1, p, q, pressed: this.down || this.tap, open: true }
    const lateral = Math.min(0.307, Math.tan(cam.fov * Math.PI / 360) * cam.aspect * 0.447)
    const lp = new Vector3(-lateral, this.leftY, -0.68)
    const held = this.hold || this.keys.has('Space')
    const left: SourcePose = { mode: 'desktop', id: 2, p: lp,
      q: new Quaternion().setFromUnitVectors(FRONT, target(desktopStage).sub(lp).normalize()),
      pressed: held, open: !held }
    const command = this.command
    this.command = undefined
    this.tap = this.hold = false
    if (command === 'recenter') {
      this.leftY = 1.145
      this.lastPointer = false
    }
    if (!this.lastPointer) right.id = 0
    return { t, head, layout: desktopStage, right, left, command }
  }
}
