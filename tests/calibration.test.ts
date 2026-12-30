import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { Profiles, validOffset } from '../src/core/calibration'
import { Engine } from '../src/core/engine'
import { FRONT, type Action } from '../src/core/types'
import { frame, head, random, source } from './motion'

const center = head.p.clone().addScaledVector(FRONT, 0.55)

test('three-dimensional offset is measured in grip space within three seconds, persists by mode', () => {
  let stored = ''
  const store = { getItem: () => stored || null, setItem: (_: string,v: string) => { stored = v } }
  const engine = new Engine(new Profiles(store))
  const q = new Quaternion().setFromAxisAngle(new Vector3(0,1,0),0.66)
  const expected = new Vector3(0.036,0.012,-0.22)
  const origin = center.clone().sub(expected.clone().applyQuaternion(q))
  const raw = { ...source(origin), q }
  const events: Action[] = []
  for (let i=0;i<165;i++) {
    const f = frame(i/72,raw)
    if (i===2) f.command='calibrate'
    const out = engine.step(f)
    if (out.actions.includes('calibrated')) assert.ok(f.t>0.95 && f.t<3)
    events.push(...out.actions)
  }
  assert.deepEqual(events,['calibrate','calibrated'])
  const restored = new Profiles(store)
  assert.ok(restored.get('controller').distanceTo(expected)<1e-6)
  assert.equal(restored.get('hand').z,-0.30)
  assert.equal(restored.get('desktop').z,-0.335)
  const next = new Engine(restored).step(frame(4,{...raw,q:new Quaternion()}))
  assert.ok(next.wand!.tip.distanceTo(expected.clone().add(origin))<1e-6)
})

test('cancel and tracking timeout preserve the previous calibration', () => {
  const p = new Profiles(undefined,{hand:[0.02,0.01,-0.14]})
  const engine = new Engine(p)
  engine.step({ ...frame(0,null), command:'calibrate' })
  assert.deepEqual(engine.step({ ...frame(0.1,null), command:'cancel' }).actions,['cancel'])
  engine.step({ ...frame(1,null), command:'calibrate' })
  assert.deepEqual(engine.step(frame(4.01,null)).actions,['cancel'])
  assert.deepEqual(p.snapshot(),{hand:[0.02,0.01,-0.14]})
})

test('manual trigger accepts an off-axis tip, ignores the activation press', () => {
  const engine = new Engine(new Profiles())
  const hand = { ...source(center.clone().add(new Vector3(0.13,0,0.07))), q:new Quaternion(), pressed:true }
  engine.step({ ...frame(0,hand),command:'calibrate' })
  for (let i=1;i<=23;i++) {
    hand.pressed = i<15 || i===23
    const out=engine.step(frame(i/72,hand))
    assert.deepEqual(out.actions,i===23?['calibrated']:[])
  }
  assert.ok(engine.profiles.get('controller').distanceTo(new Vector3(-0.13,0,-0.07))<1e-6)
})

test('left pinch can grab and adjust a virtual tip and release to commit', () => {
  const engine = new Engine(new Profiles())
  const hand = source(center.clone().add(new Vector3(0,0,0.31)),'hand',FRONT)
  const left = { ...source(center,'hand'), pinch:center.clone() }
  engine.step({ ...frame(0,hand,left),command:'calibrate' })
  for(let i=1;i<=32;i++) {
    left.pressed=i>=10 && i<32
    if(i>10 && i<32) left.pinch.x +=0.002
    const out=engine.step(frame(i/72,hand,left))
    assert.deepEqual(out.actions,i===32?['calibrated']:[])
  }
  assert.ok(engine.profiles.get('hand').distanceTo(new Vector3(0.042,0,-0.31))<1e-5)
})

test('blocked storage, invalid vectors and malformed JSON safely fall back', () => {
  const p=new Profiles({getItem:()=>'{',setItem:()=>{throw Error('disabled')}})
  assert.equal(p.persistent,false)
  assert.equal(p.save('hand',new Vector3(0,0,-0.26)),true)
  assert.equal(p.save('hand',new Vector3(0,0,Infinity)),false)
  assert.equal(validOffset(new Vector3(0.001,0,0)),false)
  assert.ok(p.get('hand').z===-0.26)
})

test('a steady but noisy hand saves a stable 3D tip within the calibration window', () => {
  for (const rate of [60,72,90,120]) {
    for (let k=1; k<=50; ++k) {
      const rng = random(k*712)
      const engine = new Engine(new Profiles())
      const jitter = () => new Vector3(rng()-0.5,rng()-0.5,rng()-0.5).multiplyScalar(0.012)
      const expected = new Vector3(0,0,-0.31)
      let saved = false
      for (let i=0; i<5*rate; ++i) {
        const hand = source(center.clone().sub(expected).add(jitter()),'hand',expected.clone().add(jitter()).normalize())
        const f = frame(i/rate,hand)
        if (i===2*rate) f.command='calibrate'
        if (engine.step(f).actions.includes('calibrated')) {
          assert.ok(engine.profiles.get('hand').distanceTo(expected)<0.004)
          saved = true
          break
        }
      }
      assert.ok(saved,'missing confirmation at '+rate+' Hz, trial '+k)
    }
  }
})
