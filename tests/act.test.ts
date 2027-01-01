import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FirstAct, BARS, BEAT, BEATS, BPM, DURATION, WINDOW } from '../src/act/performance'
import { arpeggio, bars, score } from '../src/act/score'
import { Engine } from '../src/core/engine'
import { Profiles } from '../src/core/calibration'
import { frame } from './motion'

test('one Swirl is the first downbeat, independent of idle time and display frame count',()=>{
  const a = new FirstAct()
  a.update(106.5,['lift','flick'])
  assert.deepEqual([a.phase,a.bar,a.expression,a.raised],['waiting',0,0,0])
  a.update(108.25,['swirl'])
  assert.deepEqual([a.start,a.beats,a.bar,a.expression,a.raised,a.run],[108.25,0,1,1,0,1])
  a.update(111.25,['swirl'])
  assert.equal(a.start,108.25)
  assert.equal(a.elapsed,3)
  a.update(111.251,['lift'])
  assert.equal(a.entry,5)
  a.update(112.6,['lift'])
  assert.equal(a.entry,5)
  assert.equal(a.raised,1)
  a.update(a.start+44.999,[])
  assert.equal(a.bar,24)
  assert.equal(a.running,true)
  a.update(a.start+45,[])
  assert.deepEqual([a.phase,a.bar,a.beats,a.expression,a.running],['bow',24,72,5,false])
  a.update(190.5,['swirl','lift','flick'])
  assert.equal(a.elapsed,45)
  assert.equal(a.run,1)
})

test('the next beat is strict on its boundary and there is no 73rd beat',()=>{
  for(let i=0; i<72; ++i) {
    const a = new FirstAct()
    a.update(2,['swirl'])
    a.update(2+i*BEAT,['lift'])
    assert.equal(a.entry,i+1)
    a.update(2+DURATION,['flick'])
    assert.equal(a.hits,0)
    assert.equal(a.phase,'bow')
  }
})

test('feedback lasts 120 ms and bar misses show surprise, then recovery without stopping',()=>{
  const a = new FirstAct()
  a.update(0,['swirl'])
  assert.equal(a.flash,1)
  a.update(.06,[])
  assert.equal(a.spring,1)
  a.update(.15,[])
  assert.equal(a.flash,0)
  a.update(.24,['lift'])
  const at = a.nextCue*BEAT
  assert.ok(Number.isFinite(at))
  a.update(at+WINDOW+.01,[])
  assert.deepEqual([a.missed,a.expression,a.phase],[1,2,'waltz'])
  a.update(at+BEAT-.11,['flick'])
  assert.deepEqual([a.hits,a.expression,a.phase],[1,1,'waltz'])
  a.update(at+BEAT+.01,['flick'])
  assert.equal(a.hits,1)
  a.update(at+3*BEAT+.119,['flick'])
  a.update(at+3*BEAT+.47,[])
  assert.deepEqual([a.hits,a.missed],[2,1])
  a.update(at+6*BEAT+.4,[],true)
  assert.equal(a.missed,1)
  a.update(at+7*BEAT+WINDOW+.001,['flick'])
  assert.equal(a.hits,2)
  assert.equal(a.expression,2)
})

test('strings finish even with no Lift, and replay re-arms exactly one Swirl',()=>{
  const a = new FirstAct()
  a.update(1,['swirl'])
  a.update(46,[])
  assert.deepEqual([a.phase,a.expression,a.raised,a.missed],['bow',5,0,0])
  for (const t of [50,55,60]) {
    a.update(t,['replay'])
    assert.deepEqual([a.phase,a.raised,a.expression,a.hits,a.entry],['waiting',0,0,0,Infinity])
    a.update(t+.2,['swirl'])
    a.update(t+.9,['lift'])
    a.update(t+2.08,['flick'])
    assert.equal(a.hits,1)
  }
  assert.equal(a.run,4)
})

test('the engine follows musicTime, even with display clock jumps, and replay interrupts calibration',()=>{
  const e = new Engine(new Profiles())
  e.act.update(20,['swirl'])
  e.step({...frame(14,null),musicTime:20.55})
  assert.ok(Math.abs(e.act.elapsed-.55)<1e-8)
  const cal = e.step({...frame(18,null),musicTime:21.12,command:'calibrate'})
  assert.equal(cal.calibration.active,true)
  const result = e.step({...frame(18.01,null),musicTime:21.14,command:'replay'})
  assert.deepEqual(result.actions,['cancel','replay'])
  assert.deepEqual([result.act.phase,result.calibration.active,result.pot.awakened],['waiting',false,false])
})

test('24 original bars in 3/4, ordered polyphonic score and harmonic harp replies',()=>{
  assert.deepEqual([BPM,BEAT,BEATS,BARS,DURATION,bars.length],[96,.625,72,24,45,24])
  for (const events of [score.bed,score.dance]) {
    let last = 0
    for(const n of events) {
      assert.ok(n.beat>=last && n.beats>0 && n.beat+n.beats<=BEATS)
      assert.ok(n.key>=32 && n.key<=96 && n.level>0 && n.level<1)
      last = n.beat
    }
  }
  for(let i=0; i<BEATS; ++i){
    if(i%3===0) assert.ok(score.bed.some(n=>n.beat===i && n.instrument==='cello'))
    if(i<70) assert.ok(score.dance.some(n=>n.beat===i && n.instrument==='celesta'))
    const harmony=bars[Math.floor(i/3)].slice(1,4).map(n=>n%12)
    assert.ok(arpeggio(i).every(k=>harmony.includes(k%12)))
  }
  assert.ok(score.bed.every(n=>['cello','viola','pizz'].includes(n.instrument)))
  assert.ok(score.dance.every(n=>['clarinet','flute','celesta'].includes(n.instrument)))
})
