import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { sweepHits } from '../src/core/gestures'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { anchor, frame, simulate, source } from './motion'
import type { Action } from '../src/core/types'

test('fast deflection checks the entire segment', () => {
  assert.equal(sweepHits(new Vector3(-2, 0, 0), new Vector3(2, 0, 0), 0.25), true)
  assert.equal(sweepHits(new Vector3(-2, 0, 0), new Vector3(-1, 0, 0), 0.25), false)
  assert.equal(sweepHits(new Vector3(-2, 0.3, 0), new Vector3(2, 0.3, 0), 0.25), false)
})

for (const mode of ['controller', 'hand'] as const) {
  for (const length of [0.09, 0.33, 0.64]) {
    const params = { length, mode, rate: 72, jitter: 0.001, wrist: 0.38 }
    test(mode + ' length ' + length + 'm — short stop / lift / deflect / both orbits', () => {
      assert.deepEqual(simulate({ ...params, duration: 0.085, path: u => new Vector3(0.01 * u, -0.075 * u, 0) }), ['flick'])
      assert.deepEqual(simulate({ ...params, duration: 0.19, path: u => new Vector3(0, 0.185 * u, 0) }), ['lift'])
      assert.deepEqual(simulate({ ...params, duration: 0.17, path: u => new Vector3(0.39 * (u - 0.5), 0, 0) }), ['slash'])
      for (const sign of [-1, 1]) {
        for (const radius of [0.045, 0.1, 0.154]) {
          const orbit = simulate({ ...params, duration: 0.82, path: u =>
            new Vector3(radius * Math.cos(2 * Math.PI * u), 0, sign * radius * Math.sin(2 * Math.PI * u)) })
          assert.deepEqual(orbit, ['swirl'], 'orbit ' + sign + ' radius ' + radius + ' got ' + orbit)
        }
      }
    })
  }
  test(mode + ' — noisy rest does not cast for 15 s', () => {
    assert.deepEqual(simulate({ mode, length: 0.32, rate: 90, jitter: 0.0045, duration: 15,
      path: () => new Vector3() }), [])
  })
  test(mode + ' — left-hand rise, press and two-second aimed hold', () => {
    const engine = new Engine(new Profiles())
    const actions: Action[] = []
    let frozenAt = -1
    let time = -1
    for (let i = 0; i < 360; i++) {
      const t = i / 72
      const p = new Vector3(-0.15, 1.1 + (t < 1 ? t : Math.max(0, 2 - t)) * 0.3, -0.25)
      const l = source(p, mode)
      l.open = t < 2.2
      l.pressed = !l.open
      const out = engine.step(frame(t, source(anchor.clone(), mode), l))
      actions.push(...out.actions)
      if (out.actions.includes('hold')) { frozenAt = t; time = out.pot.clock }
      if (t > 2.3 && t < frozenAt + 2 - 0.001) assert.equal(out.pot.clock, time)
      if (t >= frozenAt + 2) assert.equal(out.pot.frozen, false)
    }
    assert.deepEqual(actions, ['raise', 'press', 'hold'])
  })
}
