import { Vector3 } from 'three'
import { tuning } from '../config'
import { UP, clamp, direction, type Head, type Layout, type Tool } from './types'

export interface Surface {
  points: Vector3[]
  label?: string
}

const settings = tuning.stage

export function localPoint(stage: Layout, x: number, y: number, z: number) {
  return new Vector3(x, y, z).applyAxisAngle(UP, stage.yaw).add(stage.p)
}

export function target(stage: Layout, lift = 0) {
  return localPoint(stage, 0, settings.cauldronHeight + lift, 0)
}

export function toolsAt(stage: Layout): Record<Tool, Vector3> {
  const side = stage.kind === 'desktop' ? 0.502 : 0.458
  const high = stage.kind === 'desktop' ? 0.205 : 0.05
  return {
    calibrate: localPoint(stage, side, 0.542 + high, 0.085),
    recenter: localPoint(stage, side + 0.01, 0.4 + high, 0.085),
    sound: localPoint(stage, side + 0.019, 0.258 + high, 0.085),
  }
}

function yawAt(head: Head) {
  const f = direction(head.q)
  if (f.x * f.x + f.z * f.z < 0.005) {
    const x = new Vector3(1, 0, 0).applyQuaternion(head.q)
    return Math.atan2(-x.z, x.x)
  }
  return Math.atan2(-f.x, -f.z)
}

export function fallback(head: Head): Layout {
  const yaw = yawAt(head)
  const p = new Vector3(0, -settings.below, -settings.ahead).applyAxisAngle(UP, yaw).add(head.p)
  return { p, yaw, kind: 'fallback' }
}

// A bounding box can span empty space on L-shaped tables. Require the whole
// footprint to fit inside the projected polygon, including concave edges.
export function fitsDisk(points: Vector3[], x: number, z: number, radius: number) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i]
    const dx = b.x - a.x, dz = b.z - a.z
    if ((a.z > z) !== (b.z > z) && x < a.x + dx * (z - a.z) / dz) inside = !inside
    const l2 = dx * dx + dz * dz
    if (l2 < 1e-10) continue
    const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2)
    if ((a.x + u * dx - x) ** 2 + (a.z + u * dz - z) ** 2 < radius * radius) return false
  }
  return inside
}

export function findTable(head: Head, surfaces: Surface[], floorKnown: boolean): Layout | undefined {
  const base = fallback(head)
  let best: Layout | undefined
  let score = Infinity
  for (const { points, label } of surfaces) {
    if (points.length < 3 || /floor|ceiling|wall|door|window|couch|bed|chair|sofa/i.test(label ?? '')) continue
    const y = points[0].y
    const h = head.p.y - y
    if (h < 0.28 || h > 1.12 || (floorKnown && (y < 0.45 || y > 1.18))) continue
    if (points.some(p => Math.abs(p.y - y) > 0.03)) continue
    const xs = points.map(p => p.x), zs = points.map(p => p.z)
    const minX = Math.max(head.p.x - 2, Math.min(...xs)), maxX = Math.min(head.p.x + 2, Math.max(...xs))
    const minZ = Math.max(head.p.z - 2, Math.min(...zs)), maxZ = Math.min(head.p.z + 2, Math.max(...zs))
    const consider = (x: number, z: number) => {
      const dx = head.p.x - x, dz = head.p.z - z
      const depth = Math.hypot(dx, dz)
      if (depth < settings.minDepth || depth > settings.maxDepth) return
      const yaw = Math.atan2(dx, dz)
      if (Math.cos(yaw - base.yaw) < Math.cos(settings.maxSideAngle)) return
      const cost = Math.hypot(x - base.p.x, z - base.p.z, (h - settings.below) * 0.45)
        - (/table|desk|counter/i.test(label ?? '') ? 0.35 : 0)
      if (cost < score && fitsDisk(points, x, z, settings.clearance)) {
        score = cost
        best = { p: new Vector3(x, y, z), yaw, kind: 'table' }
      }
    }
    consider(base.p.x, base.p.z)
    consider((minX + maxX) / 2, (minZ + maxZ) / 2)
    for (let x = minX + settings.clearance; x <= maxX - settings.clearance; x += 0.075) {
      for (let z = minZ + settings.clearance; z <= maxZ - settings.clearance; z += 0.075) consider(x, z)
    }
  }
  return best
}

export class StagePlanner {
  private stage?: Layout
  private deadline = 0
  private origin?: Head
  private locked = false

  reset() {
    this.stage = undefined
    this.locked = false
  }

  update(head: Head, t: number, surfaces: () => Surface[], floorKnown: boolean, performed: boolean) {
    if (!this.stage) {
      this.origin = { p: head.p.clone(), q: head.q.clone() }
      this.stage = fallback(head)
      this.deadline = t + settings.scanSeconds
    }
    if (!this.locked && this.origin) {
      if (performed || t > this.deadline) this.locked = true
      else {
        const table = findTable(this.origin, surfaces(), floorKnown)
        if (table) {
          this.stage = table
          this.locked = true
        }
      }
    }
    return this.stage
  }
}
