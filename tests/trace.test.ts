import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { Playback, Recorder, parseTrace, packFrame, unpackFrame } from '../src/debug/trace'
import { anchor, frame, source } from './motion'
import type { Action } from '../src/core/types'

function recordMotion() {
  const p = new Profiles(undefined,{hand:[0,0,-0.109]})
  const engine = new Engine(p)
  const recorder = new Recorder()
  recorder.start(p)
  const actions: Action[]=[]
  for(let i=0;i<180;i++) {
    const a=2*Math.PI*Math.max(0,Math.min(1,(i-12)/64))
    const offset=new Vector3(0.11*Math.cos(a),0.11*Math.sin(a),0)
    const right=i>84&&i<91 ? null : source(anchor.clone().add(offset),i<115?'hand':'controller')
    const left=source(new Vector3(-0.15,1.1+Math.max(0,i-123)/185,-0.28))
    const result=engine.step(frame(2+i/72,right,left))
    recorder.push(result)
    actions.push(...result.actions)
  }
  recorder.stop()
  return {trace:recorder.trace!,actions}
}

test('round trip preserves nulls, switches, raw coordinates and trigger counts at 30 and 120 fps', () => {
  const {trace,actions} = recordMotion()
  assert.deepEqual(actions,['swirl','raise'])
  const data = parseTrace(JSON.stringify(trace))
  assert.equal(data.frames.length,180)
  assert.equal(data.frames[86][6],null)
  assert.equal(data.frames[130][6]?.[0],'controller')
  assert.deepEqual(data.offsets,{hand:[0,0,-0.109]})
  for (const rate of [30,120]) {
    const playback=new Playback(data)
    const replayEvents:Action[]=[]
    playback.speed=rate===30?0.25:2
    for(let i=0;i<2000&&!playback.done;i++)playback.advance(1/rate,out=>replayEvents.push(...out.actions))
    assert.ok(playback.done)
    assert.deepEqual(replayEvents,actions)
  }
})

test('frame stepping processes one sample, never trusts pre-recorded action labels', () => {
  const { trace }=recordMotion()
  const playback=new Playback(trace)
  trace.frames[0][9]=['lift']
  playback.paused=true
  playback.advance(1,()=>assert.fail('paused'))
  assert.equal(playback.position,0)
  playback.advance(0,out=>assert.deepEqual(out.actions,[]),true)
  assert.equal(playback.position,1)
})

test('import rejects malformed coordinates, backwards timestamps and broken quaternions', () => {
  const {trace}=recordMotion()
  for (const mutate of [
    (f:typeof trace.frames)=>{f[0][1].pop()},
    (f:typeof trace.frames)=>{f[3][0]=f[2][0]},
    (f:typeof trace.frames)=>{f[3][6]![3]=[0,0,0,0]},
  ]) {
    const copy=structuredClone(trace)
    mutate(copy.frames)
    assert.throws(()=>parseTrace(JSON.stringify(copy)))
  }
})

test('recorded browser run separates the return stroke from the following lift', () => {
  const json = readFileSync(new URL('../public/sim/desktop-trace.json',import.meta.url),'utf8')
  const trace = parseTrace(json)
  const playback = new Playback(trace)
  const log: Action[]=[]
  playback.advance(14,out=>log.push(...out.actions))
  assert.ok(playback.done)
  assert.deepEqual(log,['swirl','swirl','press','lift','raise','flick','slash','hold'])
  assert.deepEqual(log,trace.frames.flatMap(row=>row[9] ?? []))
})

test('captured M2 performance re-runs at a different display rate and preserves all musical events',()=>{
  const data = parseTrace(readFileSync(new URL('../public/sim/act-one-trace.json',import.meta.url),'utf8'))
  for (const [speed,hz] of [[.5,30],[1,72],[2,120]]) {
    const p = new Playback(data), actions: Action[] = []
    const expressions = new Set<number>()
    let hits=0,misses=0,time=0
    p.speed=speed
    for(let i=0;!p.done&&i<20000;i++)p.advance(1/hz,out=>{
      actions.push(...out.actions)
      expressions.add(out.act.expression)
      hits=out.act.hits
      misses=out.act.missed
      time=out.act.elapsed
    })
    assert.deepEqual(actions, data.frames.flatMap(r=>r[9]??[]))
    assert.deepEqual(actions,['swirl','lift',...Array(20).fill('flick')])
    assert.deepEqual([...expressions],[0,1,2,5])
    assert.deepEqual([p.done,hits,misses,time],[true,20,2,45])
  }
})

test('placement, audio timestamps and scroll input survive a raw trace round trip',()=>{
  const f=frame(.6,null)
  f.musicTime=74.1
  f.command='replay'
  f.layout={...f.layout,origin:{p:new Vector3(0,1.52,0),yaw:.5},wall:{p:new Vector3(.13,1.68,-2.36),yaw:.51}}
  const json=JSON.stringify({format:'atelier-m1/1',offsets:{},frames:[packFrame(f,['replay'])]})
  const restored=unpackFrame(parseTrace(json).frames[0])
  assert.deepEqual(restored.layout,f.layout)
  assert.equal(restored.command,'replay')
  assert.equal(restored.musicTime,74.1)
})
