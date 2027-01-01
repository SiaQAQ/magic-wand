import { Quaternion, Vector3 } from 'three'
import { tuning } from '../config'
import { Profiles, type Offsets } from '../core/calibration'
import { Engine, type Result } from '../core/engine'
import type { Frame, Layout, Mode, SourcePose, Action } from '../core/types'

type PoseRow = [Mode, number, number[], number[], boolean, boolean, number[]?, number[]?]
type Located = [number[], number] | null
type Row = [
  number, number[], number[], number[], number, Layout['kind'],
  PoseRow | null, PoseRow | null, Frame['command']?, Action[]?, number?, Located?, Located?,
]
export type Trace = { format: 'atelier-m1/1', offsets: Offsets, frames: Row[] }

function pack(pose: SourcePose | null): PoseRow | null {
  return pose && [pose.mode, pose.id, pose.p.toArray(), pose.q.toArray(), pose.pressed, pose.open,
    pose.ray?.toArray(), pose.pinch?.toArray()]
}

function unpack(row: PoseRow | null): SourcePose | null {
  return row && {
    mode: row[0], id: row[1], p: new Vector3().fromArray(row[2]), q: new Quaternion().fromArray(row[3]),
    pressed: row[4], open: row[5], ray: row[6] ? new Vector3().fromArray(row[6]) : undefined,
    pinch: row[7] ? new Vector3().fromArray(row[7]) : undefined,
  }
}

export function packFrame(frame: Frame, actions: Action[]): Row {
  const { head, layout } = frame
  const locate = (p: Layout['wall']): Located => p ? [p.p.toArray(), p.yaw] : null
  return [frame.t, head.p.toArray(), head.q.toArray(), layout.p.toArray(), layout.yaw, layout.kind,
    pack(frame.right), pack(frame.left), frame.command, [...actions], frame.musicTime, locate(layout.origin), locate(layout.wall)]
}

export function unpackFrame(row: Row): Frame {
  const locate = (q?: Located) => q ? {p:new Vector3().fromArray(q[0]), yaw:q[1]} : undefined
  return {
    t: row[0], musicTime: row[10] ?? undefined, head: { p: new Vector3().fromArray(row[1]), q: new Quaternion().fromArray(row[2]) },
    layout: { p: new Vector3().fromArray(row[3]), yaw: row[4], kind: row[5], origin: locate(row[11]), wall: locate(row[12]) },
    right: unpack(row[6]), left: unpack(row[7]), command: row[8] ?? undefined,
  }
}

function vector(v: unknown, n = 3) {
  return Array.isArray(v) && v.length === n && v.every(x => Number.isFinite(x) && Math.abs(x) < 1000)
}
function rotation(q: number[]) {
  return vector(q, 4) && Math.abs(Math.hypot(...q) - 1) < 0.001
}
function poseOk(p: PoseRow | null) {
  return p === null || (Array.isArray(p) && ['hand', 'controller', 'desktop'].includes(p[0]) &&
    Number.isInteger(p[1]) && vector(p[2]) && rotation(p[3]) &&
    typeof p[4] === 'boolean' && typeof p[5] === 'boolean' &&
    (p[6] == null || vector(p[6])) && (p[7] == null || vector(p[7])))
}

export function parseTrace(json: string): Trace {
  const data = JSON.parse(json) as Trace
  if (data?.format !== 'atelier-m1/1' || !Array.isArray(data.frames) || !data.frames.length ||
      data.frames.length > tuning.trace.maxFrames) throw Error('轨迹文件格式或长度无效')
  let previous = -Infinity
  for (const r of data.frames) {
    if (!Array.isArray(r) || !Number.isFinite(r[0]) || r[0] <= previous || r[0] - data.frames[0][0] > tuning.trace.seconds + 1 ||
        !vector(r[1]) || !rotation(r[2]) || !vector(r[3]) || !Number.isFinite(r[4]) ||
        !['desktop', 'table', 'fallback'].includes(r[5]) || !poseOk(r[6]) || !poseOk(r[7]) ||
        !(r[8] == null || ['calibrate', 'sound', 'cancel', 'recenter', 'replay'].includes(r[8])) ||
        [r[11],r[12]].some(a=>a!=null && (!Array.isArray(a) || !vector(a[0]) || !Number.isFinite(a[1]))) ||
        (r[10] != null && !Number.isFinite(r[10])) ||
        (r[9] != null && (!Array.isArray(r[9]) || !r[9].every(a => typeof a === 'string')))) {
      throw Error('轨迹包含无效帧')
    }
    previous = r[0]
  }
  return { format: data.format, frames: data.frames, offsets: new Profiles(undefined, data.offsets).snapshot() }
}

// Store raw samples, including nulls. Replaying only the final wand tip would
// bypass filtering, loss recovery, calibration and source changes.
export class Recorder {
  trace?: Trace
  recording = false
  start(profiles: Profiles) {
    this.trace = { format: 'atelier-m1/1', frames: [], offsets: profiles.snapshot() }
    this.recording = true
  }
  stop() { this.recording = false }
  push(out: Result) {
    if (!this.recording || !this.trace) return
    const frames = this.trace.frames
    if (frames.length && out.frame.t <= frames[frames.length - 1][0]) return
    if (frames.length && out.frame.t - frames[0][0] > tuning.trace.seconds) {
      this.stop()
      return
    }
    frames.push(packFrame(out.frame, out.actions))
    if (frames.length >= tuning.trace.maxFrames || out.frame.t - frames[0][0] >= tuning.trace.seconds) this.stop()
  }
}

export class Playback {
  private cursor = 0
  private elapsed = 0
  private engine: Engine
  private rows: Row[]
  paused = false
  speed = 1

  constructor(trace: Trace) {
    this.rows = trace.frames
    this.engine = new Engine(new Profiles(undefined, trace.offsets))
  }

  get done() { return this.cursor >= this.rows.length }
  get position() { return this.cursor }

  advance(dt: number, onSample: (out: Result) => void, single = false) {
    if (this.paused && !single) return
    if (!single) this.elapsed += dt * this.speed
    while (!this.done) {
      const row = this.rows[this.cursor]
      const at = row[0] - this.rows[0][0]
      if (!single && at > this.elapsed) break
      onSample(this.engine.step(unpackFrame(row)))
      this.cursor++
      if (single) {
        this.elapsed = at
        break
      }
    }
  }
}
