import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NormalBlending, Vector3 } from 'three'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { WandTrail } from '../src/render/ribbon'
import { SessionStats } from '../src/platform/stats'
import { anchor, axis, frame, random, source } from './motion'

function scene() {
  const trail = new WandTrail()
  const engine = new Engine(new Profiles())
  const stats = new SessionStats()
  let index = 0
  const tick = (x: number | null, audio = false, dt = 1) => {
    const p = anchor.clone()
    p.x += x ?? 0
    const result = engine.step(frame(index / 72, x === null ? null : source(p)))
    index += dt
    trail.draw(result)
    stats.sample(result, !!result.wand, trail.mesh.visible, audio)
    return result
  }
  return { trail, stats, tick }
}

test('the first reliable moving frame produces an opaque triangle strip and a timestamp', () => {
  const { trail, tick, stats } = scene()
  tick(0)
  tick(0)
  tick(0)
  assert.equal(trail.mesh.visible, false)
  tick(0.081, true)
  assert.equal(trail.samples, 2)
  assert.equal(trail.mesh.geometry.drawRange.count, 6)
  assert.equal(trail.mesh.material.blending, NormalBlending)
  assert.equal(trail.mesh.material.transparent, false)
  assert.equal(trail.mesh.material.depthWrite, true)
  const p = trail.mesh.geometry.getAttribute('position')
  assert.ok(Math.hypot(p.getX(3)-p.getX(2), p.getY(3)-p.getY(2), p.getZ(3)-p.getZ(2)) > 0.008)
  const report = stats.summary()
  assert.equal(report.firstMotionMs, report.firstRibbonMs)
  assert.equal(report.firstRibbonMs, 42)
  assert.equal(report.firstWandAudioMs, 42)
  for (let i=0; i<90; i++) tick(0.081)
  assert.equal(trail.samples, 0)
  assert.equal(trail.mesh.visible, false)
})

test('a resumed ribbon never spans a short occlusion or a large frame gap', () => {
  const { trail, tick, stats } = scene()
  tick(0)
  tick(0)
  tick(0.08)
  for (let i=0; i<6; i++) tick(null)
  for (let i=0; i<14; i++) tick(-0.3)
  tick(-0.36)
  const p = trail.mesh.geometry.getAttribute('position')
  assert.ok(trail.samples >= 2)
  for (let i=0; i<trail.samples*2; ++i) assert.ok(p.getX(i)<-0.1)
  tick(-0.36, false, 16)
  assert.equal(tick(0.47).breakTrail, true)
  tick(0.47)
  tick(0.52)
  assert.equal(trail.samples, 2)
  assert.ok(p.getX(0)>0.5)
  assert.equal(stats.summary().longFramesOver20ms, 1)
  assert.equal(stats.summary().longestFrameMs, 222.2)
  trail.reset()
  assert.equal(trail.mesh.visible, false)
  assert.equal(trail.samples, 0)
})

test('no stationary brush or air cue at 72, 90 or 120 Hz with noisy joint positions and aim', () => {
  for (const rate of [72,90,120]) {
    const engine = new Engine(new Profiles())
    const trail = new WandTrail()
    const rng = random(1234)
    const jitter = () => new Vector3(rng()-0.5,rng()-0.5,rng()-0.5).multiplyScalar(0.009)
    let peak = 0
    for (let i=0; i<10*rate; i++) {
      const input = source(anchor.clone().add(jitter()),'hand',axis.clone().multiplyScalar(0.31).add(jitter()).normalize())
      const out = engine.step(frame(i/rate,input))
      peak = Math.max(peak,out.wand!.speed)
      trail.draw(out)
      assert.equal(out.actions.length,0)
      assert.equal(trail.samples,0)
      assert.equal(out.wand!.feedbackSpeed,0)
    }
    assert.ok(peak>0.15)
    for (let i=0; i<6; i++) {
      const input = source(anchor.clone().add(new Vector3(0.01*i,0,0)),'hand',axis)
      trail.draw(engine.step(frame(10+i/rate,input)))
    }
    assert.ok(trail.mesh.visible)
  }
})
