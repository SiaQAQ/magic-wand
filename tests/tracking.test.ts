import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { Tracker } from '../src/input/tracking'
import { anchor, frame, source } from './motion'

test('One Euro preserves a constant rotation when the quaternion sign flips', () => {
  const track = new Tracker()
  const a = source(anchor)
  const b = { ...a, q: new Quaternion(-a.q.x, -a.q.y, -a.q.z, -a.q.w) }
  track.step(a, 0)
  const result = track.step(b, 1 / 72)!
  assert.ok(result.angular < 1e-6)
  assert.ok(result.q.angleTo(a.q) < 1e-6)
})

test('inertial movement is bounded for 150 ms, then expires', () => {
  const track = new Tracker()
  let last
  for (let i=0; i<=9; i++) {
    last = track.step(source(new Vector3(i * 0.045, 1, 0), 'hand'), i/72)
  }
  const short = track.step(null, 9/72 + 0.052)!
  const limit = track.step(null, 9/72 + 0.1499)!
  assert.ok(short.predicted && !short.reliable && !short.clicked)
  assert.ok(short.p.x > last!.p.x)
  assert.ok(limit.p.distanceTo(last!.p) < 0.05501)
  assert.equal(track.step(null, 9/72 + 0.151), null)
})

test('no false right or left gesture through a dropout and displaced recovery', () => {
  const engine = new Engine(new Profiles())
  for (let i=0; i<70; ++i) {
    const t = i / 72
    const hand = source(anchor.clone(), 'hand')
    if (i > 18) {
      hand.p.add(new Vector3(-0.49, 0.32, 0.13))
      hand.pressed = true
    }
    const raw = i >= 10 && i <= 18 ? null : hand
    const out = engine.step(frame(t, raw, raw))
    assert.ok(out.wand)
    if (i>=10 && i<=18) {
      assert.equal(out.wand.hand.predicted, true)
      assert.equal(out.breakTrail, true)
    }
    assert.deepEqual(out.actions, [])
  }
})

test('source changes clear motion and do not bridge a sweep or synthesize a click', () => {
  const engine = new Engine(new Profiles())
  for (let i=0;i<75;i++) {
    const right = source(i < 18 ? anchor : new Vector3(-0.39, 1.52, -0.5), i < 18 ? 'controller' : 'hand')
    if (i>=18) right.pressed = true
    const out = engine.step(frame(i/72, right, right))
    if (i===18) {
      assert.equal(out.wand?.speed, 0)
      assert.equal(out.wand?.hand.clicked, false)
      assert.equal(out.breakTrail, true)
    }
    assert.deepEqual(out.actions, [])
  }
})

test('a long break between animation frames resets filters even without a null sample', () => {
  const track = new Tracker()
  track.step(source(anchor), 0)
  const out = track.step(source(new Vector3(-1, 1.3, 0)), 1.8)!
  assert.ok(out.fresh && out.speed === 0 && !out.reliable)
})
