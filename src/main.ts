import './style.css'
import { PerspectiveCamera, WebGLRenderer } from 'three'
import { tuning } from './config'
import { Profiles } from './core/calibration'
import { Engine, type Result } from './core/engine'
import { Desktop, placeDesktop } from './input/desktop'
import { Haptics } from './platform/haptics'
import { Quest } from './platform/quest'
import { WandSound } from './platform/sound'
import { SessionStats } from './platform/stats'
import { View } from './render/view'
import { startArt, updateArt } from './render/art'
import type { DebugPanel } from './debug/panel'

document.querySelector<HTMLElement>('#stage')!.style.setProperty('--room', 'url("' + import.meta.env.BASE_URL + 'sim/atelier-m2.png")')
const canvas = document.querySelector<HTMLCanvasElement>('#atelier')!
const xrButton = document.querySelector<HTMLButtonElement>('#xr')!
const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
renderer.setClearColor(0, 0)
const camera = new PerspectiveCamera(43, 1, 0.018, 24)
const view = new View()
const desktop = new Desktop(canvas, camera)
const sound = new WandSound()
void sound.preload()
let haptics = new Haptics()
let profiles: Profiles
try { profiles = new Profiles(window.localStorage) } catch { profiles = new Profiles() }
let engine = new Engine(profiles)
let stats = new SessionStats()
let debug: DebugPanel | undefined
let output: Result | undefined
let lastTime = 0
let entering = false

function resize() {
  if (renderer.xr.isPresenting) return
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tuning.quality.pixelRatio))
  renderer.setSize(innerWidth, innerHeight, false)
  placeDesktop(camera, innerWidth, innerHeight)
}

function reset() {
  view.reset()
  desktop.reset()
  engine = new Engine(profiles)
  stats = new SessionStats()
  haptics = new Haptics()
  output = undefined
  sound.reset()
  resize()
}

const quest = new Quest(renderer, () => {
  debug?.endSession(stats, haptics.count)
  reset()
  xrButton.hidden = false
})

window.addEventListener('resize', resize)
window.addEventListener('pointerdown', () => sound.unlock(), { passive: true })
window.addEventListener('keydown', () => sound.unlock(), { passive: true })
window.addEventListener('blur', () => sound.quiet())
document.addEventListener('visibilitychange', () => { if (document.hidden) sound.quiet() })
resize()
requestAnimationFrame(startArt)

if (navigator.xr && window.isSecureContext) {
  void navigator.xr.isSessionSupported('immersive-ar').then(supported => {
    xrButton.hidden = !supported
  }).catch(() => undefined)
}
xrButton.addEventListener('click', async () => {
  if (entering || quest.session) return
  entering = true
  delete xrButton.dataset.failed
  sound.unlock()
  try {
    await quest.enter()
    xrButton.hidden = true
    reset()
    if (quest.session) debug?.startSession(quest.session, profiles)
  } catch (e) {
    console.warn('MR session unavailable', e)
    xrButton.dataset.failed = 'true'
    reset()
  } finally { entering = false }
})

function consume(result: Result, live: boolean) {
  output = result
  const { actions, frame } = result
  if (actions.includes('recenter') || actions.includes('replay')) view.reset()
  if (live) {
    if (actions.includes('recenter')) {
      quest.recenter()
    }
    if (frame.layout.kind !== 'desktop') {
      if (!actions.includes('recenter') && (actions.length || (result.wand?.feedbackSpeed ?? 0) > 0.2)) quest.lock()
      haptics.step(result, quest.inputs?.gamepads ?? {})
    }
    debug?.record(result)
  }
  sound.step(result, live ? 1 : debug?.speed ?? 1)
  view.update(result, sound.muted)
  if (import.meta.env.DEV) stats.sample(result, view.wandVisible, view.trail.mesh.visible, sound.wandCue)
}

if (import.meta.env.DEV) {
  void import('./debug/panel').then(({ DebugPanel }) => {
    debug = new DebugPanel({
      profiles, reset,
      status: () => ({ stats, output, audio: sound.status(), samples: view.trail.samples, muted: sound.muted, xr: !!quest.session }),
    })
  })
}

renderer.setAnimationLoop((milliseconds, xr) => {
  const t = milliseconds / 1000
  const dt = Math.max(0, Math.min(0.12, t - lastTime))
  updateArt(dt)
  lastTime = t
  if (entering) return
  if (!xr && debug?.playing) {
    debug.advance(dt, r => {
      if (r.frame.layout.kind !== 'desktop') {
        camera.position.copy(r.frame.head.p)
        camera.quaternion.copy(r.frame.head.q)
      }
      consume(r, false)
    })
    if (debug.idlePlayback) sound.reset()
  } else {
    const frame = xr ? quest.sample(xr, t) : desktop.sample(t, profiles)
    if (!frame) {
      sound.quiet()
      return
    }
    frame.musicTime = sound.clock(t)
    consume(engine.step(frame), true)
  }
  if (!output) return
  renderer.render(view.scene, camera)
  stats.calls = renderer.info.render.calls
  stats.triangles = renderer.info.render.triangles
  if (!xr) debug?.refresh(t)
})
