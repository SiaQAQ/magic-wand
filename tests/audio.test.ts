import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { banks, type Instrument } from '../src/config/audio'
import { zone } from '../src/platform/orchestra'
import { silkNoise, windResponse } from '../src/platform/air'
import { random } from './motion'
import { arpeggio, score } from '../src/act/score'
import { BEATS } from '../src/act/performance'

test('wind is DC-blocked pink noise with limited cutoff and low maximum gain',()=>{
  const rate=48000, samples=silkNoise(rate,random(27))
  assert.equal(samples.length,rate*2)
  const mean=samples.reduce((n,x)=>n+x,0)/samples.length
  assert.ok(Math.abs(mean)<.002)
  // Haar differences over adjacent windows isolate octaves. Equal-energy
  // octaves keep their amplitude as the window doubles. White noise falls.
  function power(size:number) {
    let v=0
    for(let i=0;i<samples.length-2*size;i+=size*2) {
      let diff=0
      for(let j=0;j<size;j++) diff+=samples[i+j]-samples[i+size+j]
      v+=(diff/size)**2
    }
    return v*size*2/samples.length
  }
  assert.ok(power(32)/power(1)>.38)
  assert.ok(power(64)/power(4)>.42)
  assert.equal(windResponse(.06).gain,0)
  assert.equal(windResponse(19).cutoff,1040)
  assert.equal(windResponse(19).gain,.114)
  assert.ok(windResponse(.4).gain<windResponse(.7).gain)
})

test('all seven mono banks contain independent non-silent, bounded 22.05 kHz notes',()=>{
  let bytes=0, notes=0
  for(const name of Object.keys(banks) as Instrument[]) {
    const b=banks[name], wav=readFileSync('public/'+b.path)
    const length=Math.round(22050*b.seconds)
    assert.equal(wav.toString('ascii',0,4),'RIFF')
    assert.equal(wav.toString('ascii',8,12),'WAVE')
    assert.equal(wav.readUInt16LE(20),1)
    assert.equal(wav.readUInt16LE(22),1)
    assert.equal(wav.readUInt32LE(24),22050)
    assert.equal(wav.readUInt16LE(34),16)
    assert.equal(wav.length,44+length*b.roots.length*2)
    bytes+=wav.length
    for (const [i,key] of b.roots.entries()) {
      const z=zone(name,key)
      assert.equal(z.rate,1)
      assert.ok(Math.abs(z.offset*22050-i*length)<1e-6)
      const pcm=new Int16Array(wav.buffer,wav.byteOffset+44+length*i*2,length)
      let peak=0
      for (const p of pcm) peak=Math.max(peak,Math.abs(p))
      assert.ok(peak>1600 && peak<32767,name+' '+key+' peak '+peak)
      assert.ok(Math.abs(pcm.at(-1)!)<20)
      notes++
    }
  }
  assert.equal(Object.keys(banks).length,7)
  assert.equal(notes,43)
  assert.ok(bytes<3.4*1024*1024)
})

test('nearest sample selection stays in range at every pitched event',()=>{
  function check(name: Instrument,key:number) {
    const {rate,offset,seconds}=zone(name,key)
    assert.ok(rate>.68 && rate<1.46, name+' '+key)
    assert.ok(offset>=0 && offset+seconds<=banks[name].roots.length*seconds+1e-7)
  }
  for(const note of [...score.bed,...score.dance]) check(note.instrument,note.key)
  for(let i=0;i<BEATS;i++)for(const key of arpeggio(i)) check('harp',key)
})
