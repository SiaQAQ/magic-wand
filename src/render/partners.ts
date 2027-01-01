import {
  CatmullRomCurve3, Group, LatheGeometry, Mesh, Quaternion, TorusGeometry, TubeGeometry, Vector2, Vector3,
  type DataTexture, type ShaderMaterial,
} from 'three'
import { Sculpture, paintMaterial, seeded } from './paint'

type Point = [number,number,number]
type Finish = Parameters<Sculpture['add']>[1]
const xyz = (p: Point) => new Vector3(...p)

// A curved, tapering tube with a hand-cut section. Generate a smoothly
// transported frame along the stem. UV.y runs along the grain of each fibre.
function tapered(path: Point[], radii: number[], slices: number, sides: number, eccentricity = 1) {
  const curve = new CatmullRomCurve3(path.map(xyz))
  const g = new TubeGeometry(curve,slices,1,sides)
  const pos = g.getAttribute('position'), uv = g.getAttribute('uv')
  for (let i=0; i<=slices; ++i) {
    const u=i/slices, p=curve.getPointAt(u)
    const span = u*(radii.length-1)
    const k = Math.min(radii.length-2,Math.floor(span))
    const r = radii[k] + (radii[k+1]-radii[k])*(span-k)
    for (let j=0; j<=sides; ++j) {
      const t = j*2*Math.PI/sides, idx = i*(sides+1)+j
      const v = p.clone().addScaledVector(g.normals[i],-r*Math.cos(t))
        .addScaledVector(g.binormals[i],r*Math.sin(t)*eccentricity)
      pos.setXYZ(idx,v.x,v.y,v.z)
      uv.setXY(idx,j/sides,1-u)
    }
  }
  g.computeVertexNormals()
  return g
}

function collar(s: Sculpture, p: Point, axis: Vector3, r: number, w: number, finish: Finish, count=20) {
  const ring = new TorusGeometry(r,w,6,count)
  ring.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,0,1),axis.clone().normalize()))
  s.add(ring,finish,p)
}

export const spout = new Vector3(0.223,0.248,0.018)

function teapot(material: ShaderMaterial) {
  const s = new Sculpture()
  const profile = [
    [0.002,0.006],[0.064,0.003],[0.075,0.012],[0.055,0.027],[0.072,0.041],
    [0.095,0.066],[0.106,0.098],[0.104,0.128],[0.095,0.151],
    [0.076,0.176],[0.059,0.206],[0.054,0.234],[0.061,0.26],
    [0.07,0.269],[0.069,0.279],[0.054,0.28],[0.046,0.252],
  ]
  const clay = new LatheGeometry(profile.map(([r,y])=>new Vector2(r,y)),36)
  const pos = clay.getAttribute('position')
  for (let i=0;i<pos.count;i++) {
    const y=pos.getY(i), u=y/0.28
    const a=Math.atan2(pos.getX(i),pos.getZ(i))
    const flute=1+0.026*Math.cos(9*a+u*1.1)*Math.sin(Math.PI*u)
    pos.setXYZ(i,pos.getX(i)*flute-0.034*u*u+0.009*Math.sin(u*4),
      y+0.009*Math.sin(a)*u*u, pos.getZ(i)*flute*0.94)
  }
  clay.computeVertexNormals()
  s.add(clay,'cobalt')
  s.hoop([0,0.012,0],0.07,0.0045,'gold',true,32)
  s.hoop([0,0.026,0],0.057,0.0032,'bronze',true,32)
  s.bead([-0.038,0.261,0],[0.057,0.007,0.058],'velvet',0.118,20)
  const handle: Point[] = [[-0.076,0.222,0],[-0.124,0.273,0],[-0.188,0.256,0],
    [-0.202,0.202,0],[-0.173,0.137,0],[-0.125,0.097,0],[-0.086,0.092,0]]
  s.add(tapered(handle,[0.024,0.018,0.014,0.012,0.012,0.015,0.023],30,10),'cobalt')
  s.curl(handle.map(([x,y])=>[x,y,0.014]),0.0029,'gold',28,5)
  s.bead([-0.085,0.235,0],[0.018,0.022,0.025],'gold',0.33,9)
  s.curl([[-0.12,0.263,0],[-0.126,0.233,0],[-0.142,0.227,0],[-0.148,0.238,0]],0.0058,'gold',10,6)
  s.bead([-0.102,0.091,0],[0.021,0.014,0.022],'bronze',0.4,8)
  const neck: Point[] = [[0.071,0.078,0.002],[0.11,0.099,0.006],[0.139,0.13,0.009],
    [0.153,0.182,0.014],[0.177,0.219,0.017],[0.207,0.235,0.018],spout.toArray() as Point]
  s.add(tapered(neck,[0.048,0.041,0.03,0.022,0.018,0.019,0.026],28,16),'cobalt')
  const nozzle = new Vector3(0.675,0.738,0)
  collar(s,[0.106,0.099,0.006],new Vector3(0.91,0.51,0),0.041,0.0045,'gold')
  collar(s,[0.208,0.235,0.018],nozzle,0.02,0.003,'bronze')
  collar(s,spout.toArray() as Point,nozzle,0.025,0.0049,'gold')
  s.bead([0.223,0.248,0.018],[0.023,0.002,0.023],'velvet',-0.742,14)

  const lid = new Sculpture()
    .lathe([[0.068,0],[0.074,0.006],[0.069,0.016],[0.056,0.021],[0.049,0.036],[0.029,0.048],
      [0.014,0.053],[0.003,0.053]],'cobalt',32,0.012)
    .hoop([0,0.006,0],0.073,0.0053,'gold',true,32)
    .hoop([0,0.018,0],0.061,0.0026,'gold',true,32)
    .hoop([0,0.052,0],0.018,0.004,'bronze',true,24)
    .bead([0,0.065,0],[0.014,0.022,0.014],'gold',0.12,10)
    .bead([0,0.085,0],[0.008,0.008,0.008],'ivory',0,8).mesh(material)
  const root = new Group()
  const pivot = new Group()
  const lip = new Group()
  lip.position.set(-0.04,0.276,0)
  lip.rotation.z=0.124
  lip.add(lid)
  pivot.add(s.mesh(material),lip)
  pivot.position.y=-0.166
  root.add(pivot)
  return {root,lid,pivot,material}
}

function broom(material: ShaderMaterial) {
  const handle = new Sculpture()
  const shaft:Point[]=[[0,-0.035,0],[-0.013,0.058,0.006],[0.008,0.135,0.012],[-0.006,0.195,0.008],
    [0.015,0.313,0.016],[0.009,0.389,0.026],[0.038,0.436,0.014]]
  handle.add(tapered(shaft,[0.023,0.016,0.019,0.013,0.014,0.018,0.007],29,11),'wood')
  handle.bead([0.038,0.436,0.014],[0.009,0.011,0.009],'wood',-0.32)
  handle.curl([[0.006,0.363,0.024],[-0.007,0.392,0.027],[-0.002,0.411,0.025]],0.005,'wood',9,5)
  for(const [x,y,z,angle] of [[-0.009,0.071,0.007,0.2],[-0.009,0.082,0.007,0.2],[0.01,0.385,0.024,0.18]]) {
    collar(handle,[x,y,z],new Vector3(angle,1,0),0.016,0.0027,'gold',14)
  }
  const rng=seeded(709)
  // Individual broad, ridged sheaves, then tapering stray stems at the rim.
  // Their grain follows the curve right down to the last straw.
  const skirt=new Sculpture()
  for(let i=0;i<33;i++) {
    const a = i*2.39996
    const outer=i>=14, r=outer ? 0.079+rng()*0.023 : 0.022+rng()*0.054
    const end=-0.24 - rng()*0.062 - (outer?0:0.034)
    const w=outer?0.022:0.029
    const path:Point[]=[[0.024*Math.sin(a),0.022+0.037*rng(),0.024*Math.cos(a)],
      [0.015*Math.sin(a),0,0.015*Math.cos(a)], [0.034*Math.sin(a),-0.056,0.034*Math.cos(a)],
      [0.63*r*Math.sin(a+0.2)-0.011,-0.13,r*0.61*Math.cos(a+0.2)],
      [r*Math.sin(a+0.36)-0.029,end*0.79,r*0.83*Math.cos(a+0.36)],
      [r*1.19*Math.sin(a+0.62)-0.057,end,r*0.94*Math.cos(a+0.62)]]
    const tuft=tapered(path,[0.002,0.011,0.016,w,w*0.70,0.0012],11,6,0.76)
    const uv=tuft.getAttribute('uv')
    const offset=rng()
    for(let n=0;n<uv.count;n++)uv.setX(n,offset+uv.getX(n)*0.18)
    skirt.add(tuft,'straw')
    if (i%2===0) {
      const trace:Point[]=path.slice(2).map(([x,y,z],k)=>[
        x*1.1-0.008*k,y+0.006*k,z*1.22+0.004])
      skirt.add(tapered(trace,[0.0035,0.0044,0.0038,0.00055],8,4),'straw')
    }
  }
  for(let i=0; i<5; ++i) {
    collar(handle,[0,0.009-0.007*i,0],new Vector3(-0.13,1,0.04),0.028+0.0024*i,0.0056,i===2?'gold':'wood',18)
  }
  const root=new Group()
  const bristles: Mesh = skirt.mesh(material)
  root.add(handle.mesh(material),bristles)
  return { root,bristles,material }
}

export function buildPair(map:DataTexture) {
  return { pot:teapot(paintMaterial(map)), broom:broom(paintMaterial(map)) }
}
