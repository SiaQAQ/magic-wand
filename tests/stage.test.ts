import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Quaternion } from 'three'
import { fallback, findTable, fitsDisk, StagePlanner } from '../src/core/stage'
import { head } from './motion'

const table = (y=0.76, label?:string) => ({
  label, points: [[-0.42,-1.7],[0.42,-1.7],[0.42,-0.87],[-0.42,-0.87]].map(([x,z])=>new Vector3(x,y,z)),
})

test('scanned horizontal table must support the footprint and be in front of the player', () => {
  const stage = findTable(head,[table() ],true)
  assert.equal(stage?.kind,'table')
  assert.equal(stage?.p.y,0.76)
  assert.equal(findTable(head,[table(0.1),table(0.76,'wall'),table(0.84,'floor')],true),undefined)
  const off = table()
  off.points.forEach(p=>p.z*=-1)
  assert.equal(findTable(head,[off],false),undefined)
})

test('a hole at a concave corner or too close to the rim cannot support the kettle', () => {
  const points = [[0,0],[1,0],[1,1],[0.6,1],[0.6,0.4],[0,0.4]].map(([x,z])=>new Vector3(x,0,z))
  assert.ok(fitsDisk(points,0.3,0.2,0.15))
  assert.equal(fitsDisk(points,0.5,0.5,0.02),false)
  assert.equal(fitsDisk(points,0.2,0.09,0.1),false)
})

test('fallback responds to viewer yaw, ignores pitch, persists until recentered', () => {
  const planner = new StagePlanner()
  const otherHead = { p:head.p, q:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI/2) }
  const start = planner.update(head,0,()=>[],true,false)
  assert.equal(start.kind,'fallback')
  const later = planner.update(otherHead,0.12,()=>[table()],true,true)
  assert.equal(start,later)
  assert.equal(planner.update(head,0.5,()=>[table()],true,false),start)
  planner.reset()
  const moved = planner.update(otherHead,2,()=>[],false,false)
  assert.ok(moved.p.x < -1 && Math.abs(moved.p.z)<1e-6)
  assert.equal(moved.p.y,fallback(head).p.y)
})

test('late scans and later head motion cannot move the settled stage', () => {
  const planner = new StagePlanner()
  planner.update(head,0,()=>[],true,false)
  assert.equal(planner.update(head,0.3,()=>[table()],true,false).kind,'table')
  assert.equal(planner.update(head,0.4,()=>[table(1.04)],true,false).p.y,0.76)
  planner.reset()
  planner.update(head,1,()=>[],true,false)
  assert.equal(planner.update(head,1.8,()=>[table()],true,false).kind,'fallback')
})
