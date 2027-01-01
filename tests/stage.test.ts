import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Quaternion } from 'three'
import { danceAt, fallback, findTable, findWall, fitsDisk, portraitAt, StagePlanner } from '../src/core/stage'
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

const wall = (depth: number, halfWidth = 1.4) => ({
  normal: new Vector3(0,0,-1), label:'wall',
  points: [[-halfWidth,.3],[halfWidth,.3],[halfWidth,2.4],[-halfWidth,2.4]].map(([x,y])=>new Vector3(x,y,-depth)),
})

test('walls must face the viewer with space for the gilt frame and a small offset',()=>{
  const at = findWall(head,[wall(.75),wall(2.4,.28),wall(4.5),wall(2.3)])
  assert.ok(at)
  assert.ok(Math.abs(at.p.z+2.262)<1e-8 && Math.abs(at.yaw)<1e-8)
  assert.ok(at.p.y>head.p.y)
  assert.equal(findWall(head,[{...wall(2),label:'window'}, {...wall(2),normal:new Vector3(1,0,0)}]),undefined)
})

test('table and wall can arrive in either order and lock independently of later head motion',()=>{
  for(const invert of [true,false]) {
    const planner=new StagePlanner()
    const first=planner.update(head,5,()=>[invert?wall(2.5):table()],true,false)
    assert.equal(!!first.wall,invert)
    const next=planner.update(head,5.23,()=>[invert?table():wall(2.5)],true,false)
    assert.equal(next.kind,'table')
    assert.ok(next.wall)
    const moved={...head, p:new Vector3(2,1.77,3)}
    const final=planner.update(moved,5.35,()=>[wall(2.2)],true,false)
    assert.equal(final,next)
    assert.deepEqual(portraitAt(final),next.wall)
  }
})

test('no-scan portrait stays 2.2 m ahead and dancers 40° left in seated or rotated rooms',()=>{
  for(const yaw of [-1.65,0,1.24]){
    const viewer={p:new Vector3(.35,1.15,.84), q:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw)}
    const layout=new StagePlanner().update(viewer,0,()=>[],false,false)
    const front=portraitAt(layout).p.sub(viewer.p).applyQuaternion(viewer.q.clone().invert())
    const side=danceAt(layout).p.sub(viewer.p).applyQuaternion(viewer.q.clone().invert())
    assert.ok(Math.abs(front.z+2.2)<1e-6 && Math.abs(front.x)<1e-6)
    assert.ok(Math.abs(Math.atan2(-side.x,-side.z)*180/Math.PI-40)<1e-6)
  }
})
