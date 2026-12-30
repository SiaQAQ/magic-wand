import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import type { Action } from '../src/core/types'
import { anchor, frame, random, source } from './motion'
import { corpus } from './corpus'

test('synthetic right-hand regression, 250 varying attempts per gesture and input type, no extra trigger counted as a pass', () => {
  const data=corpus(250,40261)
  for(const mode of ['controller','hand']) for(const spell of ['flick','swirl','lift','slash']) {
    const cases=data.filter(c=>c.mode===mode && c.spell===spell)
    const hits=cases.filter(c=>c.events.join()===spell).length
    assert.ok(hits/cases.length>=0.9,mode+' '+spell+' '+hits+'/'+cases.length)
  }
})

test('left hand can press, lift and hold through variable rates and small positional noise', () => {
  const rng = random(923)
  for(const mode of ['controller','hand'] as const) {
    for(let k=0;k<60;k++) {
      const rate=[60,72,90,120][k%4]
      const engine=new Engine(new Profiles())
      const actions:Action[]=[]
      const displacement=0.15+rng()*0.16
      const length=0.4+0.38*rng()
      for(let i=0;i<rate*3.1;i++) {
        const t=i/rate
        const height=displacement*(Math.min(1,Math.max(0,(t-0.18)/length))-Math.min(1,Math.max(0,(t-1.42)/length)))
        const left=source(new Vector3(-0.15,1.32-height+0.005*(rng()-0.5),-0.32),mode)
        left.pressed=t>2.65
        left.open=!left.pressed
        actions.push(...engine.step(frame(t,null,left)).actions)
      }
      assert.deepEqual(actions,['press','raise','hold'])
    }
  }
})

test('sweeping or stirring well off target, and un-aimed hold, leave the kettle alone', () => {
  const engine=new Engine(new Profiles())
  for(let i=0;i<360;i++) {
    const a=i/72*2*Math.PI
    const right=source(new Vector3(0.71+0.14*Math.sin(a),1.2+0.12*Math.cos(a),-0.28),'controller',new Vector3(1,0,0))
    const left=source(new Vector3(-0.7,1,-0.24),'hand',new Vector3(-1,0,0))
    left.pressed=i>90
    assert.deepEqual(engine.step(frame(i/72,right,left)).actions,[])
  }
})

test('a steady aim and slow repositioning do not trigger discrete spells', () => {
  const engine = new Engine(new Profiles())
  for(let i=0;i<720;++i) {
    const wave=Math.sin(i/72*1.35)
    const right=source(anchor.clone().add(new Vector3(wave*0.095,wave*0.041,0)))
    const out=engine.step(frame(i/72,right))
    assert.deepEqual(out.actions,[])
  }
})
