import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Haptics, vibrate } from '../src/platform/haptics'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { anchor, frame, source } from './motion'
import type { Action } from '../src/core/types'

test('haptics routes 25 ms taps, 60 ms rebounds and light repeated bubbling pulses', () => {
  const events: [number, number][] = []
  const right = { hapticActuators: [{pulse:(level:number,ms:number)=>{
    events.push([level,ms])
    return Promise.resolve(true)
  }}]} as unknown as Gamepad
  const haptics = new Haptics()
  const engine = new Engine(new Profiles())
  const sample = (t: number, actions: Action[] = []) => {
    const out = engine.step(frame(t,source(anchor)))
    haptics.step({...out,actions},{right})
  }
  for(const [i,name] of (['flick','lift','slash'] as const).entries()) sample(i/72,[name])
  assert.deepEqual(events.map(x=>x[1]),[25,60,60])
  assert.ok(events[0][0]<events[1][0] && events[1][0]<events[2][0])
  sample(0.06,['swirl'])
  for(let i=5;i<72;i++) sample(i/72)
  const ticks=events.slice(3)
  assert.ok(ticks.length>=7 && ticks.length<=10)
  assert.ok(ticks.every(([level,ms])=>level<0.17 && ms<40))
})

test('no hardware, rejected promises and modern dual-rumble are handled', () => {
  assert.equal(vibrate(undefined,0.5,50),false)
  assert.equal(vibrate({} as Gamepad,0.5,50),false)
  assert.equal(vibrate({hapticActuators:[{pulse:()=>Promise.reject(Error())}]} as unknown as Gamepad,0.1,10),true)
  let effect
  const pad = {vibrationActuator:{playEffect:(kind:string,args:GamepadEffectParameters)=>{
    effect=[kind,args.duration]
    return Promise.resolve('complete')
  }}} as unknown as Gamepad
  assert.ok(vibrate(pad,0.1,10))
  assert.deepEqual(effect,['dual-rumble',10])
})
