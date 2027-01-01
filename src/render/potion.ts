import {
  Color, DataTexture, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, NormalBlending,
  InstancedBufferAttribute, Object3D, PlaneGeometry, RingGeometry, ShaderMaterial, SphereGeometry,
} from 'three'
import type { FirstAct } from '../act/performance'
import type { Potion } from '../core/engine'
import { clamp } from '../core/types'
import { cauldronShell, dripModel, feetModel } from './models'
import { paintExit, paintMaterial, seeded } from './paint'
import { brushMaps } from './art'

function brew(map: DataTexture) {
  const geo = new RingGeometry(0.0001, 0.19, 52, 12).rotateX(-Math.PI / 2)
  const mat = new ShaderMaterial({
    uniforms: {
      uT: { value: 0 }, uSpin: { value: 0 }, uEnergy: { value: 0.4 }, uHot: { value: 0 },
      uPaint: { value: map }, uStir: { value: 0 },
    },
    vertexShader: `
      varying vec2 vP;
      uniform float uT, uEnergy, uStir;
      void main(){
        vec3 p = position;
        vP = p.xz / .19;
        float r = length(vP);
        float h = sin(p.x*54.+uT*2.7)*cos(p.z*58.-uT*1.98);
        p.y += h * (.003 + uEnergy*.009) + .007 * sin((r*15.-uT*3.))*uEnergy;
        p.y -= (1.-r*r)*uStir*.026;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying vec2 vP;
      uniform float uT, uSpin, uEnergy, uHot, uStir;
      uniform sampler2D uPaint;
      void main(){
        float r=length(vP);
        float angle = uSpin*.51 + r*(2.+uStir*2.5);
        float a=sin(angle), b=cos(angle);
        vec2 uv0=mat2(b,a,-a,b)*vP*.36;
        vec4 paint=texture2D(uPaint,uv0);
        float wave = .5+.5*sin(r*21.-uT*3.4+paint.r*3.);
        float t = clamp(.15+paint.r*.74+wave*.18+uEnergy*.19-r*.27,0.,1.);
        vec3 col = mix(vec3(.016,.265,.279),vec3(.039,.873,.677),t);
        col = mix(col,vec3(.87,1.,.823),smoothstep(.72,1.08,t+paint.b*.15));
        col += (paint.b-paint.a)*.17;
        col = mix(col,vec3(1.,.26,.04)+vec3(.23,.41,.13)*t,uHot*.79);
        col *= 1.-.52*smoothstep(.83,1.,r);
        float opacity = 1.;
        ${paintExit}
      }`,
  })
  return new Mesh(geo, mat)
}

function glassBubbles() {
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { uHot: { value: 0 } },
    vertexShader: `
      varying vec3 vN;
      void main(){
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 vN;
      uniform float uHot;
      void main(){
        vec3 n=normalize(vN);
        float fresnel=pow(1.-clamp(n.z,0.,1.),1.8);
        float spot=smoothstep(.923,.995,dot(n,normalize(vec3(-.5,.57,.67))));
        float caustic=smoothstep(.47,.86,dot(n,normalize(vec3(.45,-.78,.44))));
        float crescent=smoothstep(.84,.966,length(n.xy));
        vec3 teal = vec3(.034,.734,.659) + vec3(.12,.22,.07)*n.y;
        vec3 col=mix(teal,vec3(.98,.347,.082),uHot);
        col += vec3(.24,.24,.135)*caustic + .18*crescent;
        col=mix(col,vec3(1.,.998,.874),spot+.36*fresnel+.24*caustic);
        float opacity = clamp(.36+fresnel*.87+spot+caustic*.33+crescent*.2,0.,1.);
        ${paintExit}
      }`,
  })
  const bubbles = new InstancedMesh(new SphereGeometry(1, 12, 8), mat, 36)
  bubbles.frustumCulled = false
  bubbles.renderOrder = 2
  return bubbles
}

function smoke(map: DataTexture) {
  const plane = new PlaneGeometry(1,1,6,9)
  plane.setAttribute('seed', new InstancedBufferAttribute(
    Float32Array.from({ length: 16 }, (_, i) => i * 2.71), 1))
  const mat = new ShaderMaterial({
    side: DoubleSide, transparent: true, depthWrite: false, blending: NormalBlending,
    uniforms: { ...brushMaps, uPaint: { value: map }, uT: { value: 0 } },
    vertexShader: `
      attribute float seed;
      uniform float uT;
      varying vec2 vUV;
      varying float vSeed;
      void main(){
        vUV=uv;
        vSeed=seed;
        vec3 p=position;
        p.x+=sin(seed+uv.y*5.4-uT*3.1)*(.089+.12*uv.y);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: `
      uniform bool uBrushReady;
      uniform sampler2D uBrush, uPaint;
      varying vec2 vUV;
      varying float vSeed;
      void main(){
        float paint=texture2D(uPaint,vUV*.3+vSeed).r;
        float mask=1.-smoothstep(.24,.5,length(vUV-.5));
        if (uBrushReady) {
          float cell=mod(floor(vSeed),3.)==0. ? 3. : 0.;
          mask=texture2D(uBrush,vec2(cell+vUV.x,vUV.y)*.25).a;
        }
        float opacity=mask*(.46+.33*paint);
        if(opacity<.06) discard;
        vec3 col=mix(vec3(.104,.069,.101),vec3(.397,.207,.158),paint*paint);
        col+=vec3(.07,.058,.068)*sin(vSeed);
        ${paintExit}
      }
    `,
  })
  return new InstancedMesh(plane,mat,16)
}

function shadow() {
  const mesh = new Mesh(new PlaneGeometry(1.02, 0.88).rotateX(-Math.PI / 2), new ShaderMaterial({
    transparent: true, depthWrite: false, blending: NormalBlending, side: DoubleSide,
    uniforms: { uLift: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uLift;
      void main(){
        vec2 p=vUv-.5;
        float spread=1.+uLift*1.6;
        float soft=exp(-dot(p-vec2(.036,.024),p-vec2(.036,.024))*26./spread);
        float dark=1.-smoothstep(.088,.246+uLift*.5,length(p));
        vec2 feet=abs(p)-vec2(.177,.126);
        float contact=exp(-dot(feet,feet)*620.);
        float opacity = clamp(.47*soft+.45*dark+.61*contact,0.,.935)*(1.-uLift*2.8);
        vec3 col=vec3(.094,.049,.047);
        ${paintExit}
      }`,
  }))
  mesh.position.y = 0.001
  mesh.renderOrder = -3
  return mesh
}

function splatters() {
  const rng = seeded(31583)
  const root = new InstancedMesh(new SphereGeometry(1, 11, 6), new MeshBasicMaterial(), 46)
  const dummy = new Object3D()
  let n = 0
  for (const [x, z, k] of [[-0.266, 0.141, 1], [0.233, 0.154, 0.83], [-0.19, -0.212, 0.72], [0.301, 0.019, 0.59]]) {
    for (let i = 0; i < 5; i++) {
      const dx = i ? (rng() - 0.5) * 0.146 : 0
      const dz = i ? (rng() - 0.5) * 0.141 : 0
      const r = (i ? rng() * 0.012 + 0.003 : 0.026) * k
      for (let j = 0; j < 2; j++) {
        dummy.position.set(x + dx - r * j * 0.36, 0.0018 + r * j * 0.19, z + dz)
        dummy.rotation.y = rng() * 1.5
        dummy.scale.set(r * (j ? 0.43 : 1.32), r * (j ? 0.11 : 0.235), r * (j ? 0.19 : 0.88))
        dummy.updateMatrix()
        root.setMatrixAt(n, dummy.matrix)
        root.setColorAt(n++, new Color(j ? '#97ffe0' : i === 4 ? '#df9835' : '#16a990'))
      }
    }
  }
  root.count = n
  return root
}

export class Cauldron {
  root = new Group()
  private beat = 0
  private body = new Group()
  private feet
  private fluid
  private shadow = shadow()
  private drops = splatters()
  private bubbles = glassBubbles()
  private material
  private dummy = new Object3D()
  private seeds = Array.from({ length: 36 }, seeded(345))
  private steam

  constructor(map: DataTexture) {
    this.material = paintMaterial(map)
    this.feet = feetModel(this.material)
    this.fluid = brew(map)
    this.steam = smoke(map)
    this.fluid.position.y = 0.355
    this.steam.frustumCulled = false
    this.body.add(cauldronShell(this.material), dripModel(this.material), this.fluid, this.bubbles, this.steam)
    this.root.add(this.shadow, this.drops, this.body, this.feet)
  }

  update(pot: Potion, act: FirstAct) {
    const t = pot.clock
    if (!pot.frozen) this.beat = act.pulse
    const downbeat = this.beat * Math.PI * 2
    const heat = clamp((pot.heat - 0.63) * 3.9)
    const wobble = Math.sin(downbeat - 0.42) * 0.023 + 0.011 * Math.cos(2 * downbeat)
    const hit = Math.sin(pot.spring * Math.PI) * 0.079 * (pot.last === 'press' ? -1 : 1)
    const scale = 1 + wobble + hit
    this.body.scale.set(1 / Math.sqrt(scale), scale, 1 / Math.sqrt(scale))
    this.body.position.set(Math.sin(47 * t) * heat * 0.006, pot.lift + Math.abs(heat * Math.cos(t * 40)) * 0.007, 0)
    this.body.rotation.set(0.012, -0.13 + Math.cos(downbeat * 0.5) * 0.035 + (pot.last === 'slash' ? 2.4 * hit : 0),
      -0.037 + 0.021 * Math.sin(downbeat) + heat * 0.043 * Math.cos(37 * t))
    this.feet.position.y = pot.lift
    this.shadow.rotation.y = this.feet.rotation.y = -0.13
    const uniforms = this.material.uniforms
    uniforms.uHeat.value = heat
    uniforms.uFlash.value = pot.flashes
    uniforms.uMist.value = +pot.frozen
    const fluid = this.fluid.material.uniforms
    fluid.uT.value = t
    fluid.uSpin.value = pot.spin
    fluid.uEnergy.value = pot.energy
    fluid.uHot.value = this.bubbles.material.uniforms.uHot.value = heat
    fluid.uStir.value = pot.stirring
    this.shadow.material.uniforms.uLift.value = pot.lift
    const dummy = this.dummy
    const num = Math.floor(14 + 19 * pot.energy)
    for (let i = 0; i < num; i++) {
      const seed = this.seeds[i]
      const age = (seed + t * (0.32 + seed * 0.31)) % 1
      const a = i * 2.392 + pot.spin * (0.55 + seed * 0.42) + age * 0.9
      const r = (0.046 + seed * 0.115) * (1 - 0.37 * age * pot.stirring)
      const flying = i < 7 || i > 18
      const h = flying ? age * (0.152 + pot.energy * 0.185) : 0.003 + 0.008 * Math.cos(5 * t + i)
      const size = (0.008 + 0.019 * seed) * (flying ? Math.sin(Math.PI * age) ** 0.55 : 0.64 + 0.42 * Math.sin(t * 3.2 + i))
      dummy.position.set(Math.sin(a) * r, 0.36 + h, Math.cos(a) * r)
      dummy.scale.set(size, size * (flying ? 1 + 0.11 * Math.sin(6 * t + i) : 0.78), size)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      this.bubbles.setMatrixAt(i, dummy.matrix)
    }
    this.bubbles.count = num
    this.bubbles.instanceMatrix.needsUpdate = true
    this.steam.visible = heat > 0.03
    if (this.steam.visible) {
      this.steam.material.uniforms.uT.value = t
      for (let i = 0; i < 16; ++i) {
        const a = (this.seeds[i] + t * 0.59) % 1
        const size = Math.sin(a * Math.PI) * heat
        dummy.scale.set(0.167 * size, 0.239 * size, 0.036 * size)
        dummy.position.set(Math.sin(a * 7 + i % 2 * 3) * 0.088, 0.37 + a * 0.48, Math.cos(i * 7) * 0.069)
        dummy.rotation.z = Math.cos(8 * a) * 0.78
        dummy.updateMatrix()
        this.steam.setMatrixAt(i, dummy.matrix)
      }
      this.steam.instanceMatrix.needsUpdate = true
    }
  }
}
