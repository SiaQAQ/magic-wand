import type { WebGLRenderer } from 'three'
import { tuning } from '../config'
import { XRInputs, readSurfaces, transform } from '../input/xr'
import { StagePlanner } from '../core/stage'
import type { Frame } from '../core/types'

export function sessionOptions(detectPlanes = true): XRSessionInit {
  const optionalFeatures = ['local-floor', 'hand-tracking', 'tracked-sources']
  if (detectPlanes) optionalFeatures.push('plane-detection')
  return { optionalFeatures }
}

export class Quest {
  private planner = new StagePlanner()
  private detectPlanes = new URLSearchParams(location.search).get('planes') !== '0'
  private floor = false
  private performing = false
  private space?: XRReferenceSpace
  inputs?: XRInputs
  session?: XRSession

  constructor(private renderer: WebGLRenderer, private onEnd: () => void) {
    renderer.xr.enabled = true
    renderer.xr.setFramebufferScaleFactor(tuning.quality.xrScale)
    renderer.xr.setFoveation(tuning.quality.foveation)
  }

  async enter() {
    const session = await navigator.xr!.requestSession('immersive-ar', sessionOptions(this.detectPlanes))
    this.session = session
    const xr = this.renderer.xr
    this.floor = false
    try {
      try {
        await session.requestReferenceSpace('local-floor')
        this.floor = true
      } catch { /* local space still supports a viewer-relative stage */ }
      xr.setReferenceSpaceType(this.floor ? 'local-floor' : 'local')
      this.inputs = new XRInputs(session)
      await xr.setSession(session)
      this.space = xr.getReferenceSpace()!
      this.space.addEventListener('reset', this.recenter)
      this.recenter()
      const hz = tuning.quality.targetHz
      if (session.supportedFrameRates?.includes(hz) && session.updateTargetFrameRate) {
        void session.updateTargetFrameRate(hz).catch(() => undefined)
      }
    } catch (error) {
      await session.end().catch(() => undefined)
      this.session = this.inputs = undefined
      throw error
    }
    session.addEventListener('end', () => {
      this.space?.removeEventListener('reset', this.recenter)
      this.session = this.inputs = this.space = undefined
      this.onEnd()
    }, { once: true })
  }

  recenter = () => {
    this.planner.reset()
    this.performing = false
  }

  lock() { this.performing = true }

  sample(xr: XRFrame, t: number): Frame | null {
    if (!this.inputs || !this.space || xr.session !== this.session) return null
    const space = this.space
    const viewer = xr.getViewerPose(space)
    if (!viewer) return null
    const head = transform(viewer.transform)
    const layout = this.planner.update(head, t, () => this.detectPlanes ? readSurfaces(xr, space) : [],
      this.floor, this.performing)
    return { t, head, layout, ...this.inputs.sample(xr, space) }
  }
}
