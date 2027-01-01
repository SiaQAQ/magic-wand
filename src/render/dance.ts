import {
  Color, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, Object3D,
  PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3, type DataTexture,
} from 'three'
import { UP, clamp } from '../core/types'
import type { Result } from '../core/engine'
import { danceAt } from '../core/stage'
import { BEATS, DURATION } from '../act/performance'
import { buildPair, spout } from './partners'
import { star } from './models'
import { PaintArc } from './ribbon'

const TAU = Math.PI * 2
function ease(t: number) {
  const x = clamp(t)
  return x*x*(3 - 2*x)
}

// Three gold drops mark a bar. A contracting ring and the travelling star
// both reach the drop on its audio beat, before opening on the next one.
class Beats {
  root = new Group()
  private path = new PaintArc('gold', 28)
  private halo = new PaintArc('gold', 32)
  private star = new Mesh(star(0.03), new MeshBasicMaterial({ color: '#fff3b5', side: DoubleSide }))
  private drops = new InstancedMesh(new SphereGeometry(1,12,8),new MeshBasicMaterial(),3)
  private dummy = new Object3D()
  private color = new Color()

  constructor() {
    this.drops.frustumCulled = false
    this.root.add(this.drops, this.star, this.path.mesh, this.halo.mesh)
  }

  private at(i: number, p: Vector3) {
    return p.set((i - 1)*0.163, -0.07 - Math.cos(i*Math.PI)*0.032, 0.194 + 0.021*(i%2))
  }

  update(out: Result, eye: Vector3) {
    const { act } = out
    this.root.visible = act.phase === 'waltz' && act.raised > 0.47 &&
      act.beats < BEATS - 1.5 && !out.calibration.active
    if (!this.root.visible) return
    const beat = act.pulse, current = Math.floor(beat)%3, next = (current+1)%3
    const v = beat - Math.floor(beat)
    const growth = ease((act.raised - 0.47)*2) * ease(BEATS - 1.5 - act.beats)
    const jump = Math.sin(v*Math.PI)
    for (let i=0; i<3; ++i) {
      this.at(i, this.dummy.position)
      const emphasis = i === current ? 1 + 1.2*act.pulseStrength : i === next ? 0.7 + 0.33*v : 0.7
      this.dummy.scale.setScalar(growth * (i === 0 ? 0.015 : 0.012) * emphasis)
      this.dummy.updateMatrix()
      this.drops.setMatrixAt(i,this.dummy.matrix)
      this.drops.setColorAt(i,this.color.set(i === current ? '#ffe799' : '#fabb4c'))
    }
    this.drops.instanceMatrix.needsUpdate = true
    if (this.drops.instanceColor) this.drops.instanceColor.needsUpdate = true
    this.path.draw(eye,0.008*growth,(u,p) => {
      p.set(0.45*(u-0.5),-0.07-0.032*Math.cos((0.5+(u-0.5)*1.38)*TAU),0.186)
    })
    this.at(current,this.star.position).lerp(this.at(next,this.dummy.position),ease(v))
    this.star.position.y += jump*(current === 2 ? 0.092 : 0.047)
    this.star.position.z += 0.03
    this.star.scale.setScalar(growth*(0.62+act.pulseStrength*1.1))
    this.star.rotation.z = 0.36*jump
    const r = (0.023 + 0.062*(1-v))*growth
    this.halo.draw(eye,growth*0.012*Math.sin(v*Math.PI)**0.4,(u,p)=>{
      const a = u*TAU - beat*2
      this.at(next,p)
      p.x += r*Math.cos(a)
      p.y += r*Math.sin(a)
      p.z += 0.008
    })
  }
}

function penumbra() {
  const mesh = new Mesh(new PlaneGeometry(0.52,0.44).rotateX(-Math.PI/2), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uHeight: { value: 0 } },
    vertexShader: `
      varying vec2 uv0;
      void main(){ uv0=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
    `,
    fragmentShader: `
      varying vec2 uv0;
      uniform float uHeight;
      void main(){
        vec2 p = uv0-.5;
        float d = dot(p,p);
        float a = exp(-d*(23. - uHeight*7.))*.45*(1.-.56*uHeight);
        gl_FragColor = vec4(.024,.009,.006,a);
        #include <colorspace_fragment>
      }
    `,
  }))
  mesh.renderOrder = -3
  return mesh
}

export class Dance {
  root = new Group()
  private pair
  private eye = new Vector3()
  private outlet = new Vector3()
  private steam = [new PaintArc('mint',42), new PaintArc('sky',27)]
  private skirts = [new PaintArc('mint',62),new PaintArc('mint',48)]
  private beats = new Beats()
  private shadows = [penumbra(),penumbra()]

  constructor(map: DataTexture) {
    this.pair = buildPair(map)
    this.root.add(this.pair.pot.root, this.pair.broom.root, this.beats.root, ...this.shadows)
    for (const arc of [...this.steam, ...this.skirts]) this.root.add(arc.mesh)
  }

  update(out: Result) {
    const { frame, act } = out
    const place = danceAt(frame.layout)
    this.root.position.copy(place.p)
    this.root.rotation.y = place.yaw
    this.eye.copy(frame.head.p).sub(place.p).applyAxisAngle(UP, -place.yaw)
    const { pot, broom } = this.pair
    const beat = act.pulse, phase = beat*TAU, bar = phase/3
    const foot = beat - Math.floor(beat)
    const strong = Math.floor(beat)%3 === 0
    const lift = act.raised
    const final = ease((beat-58)/9)*ease((72-beat)/3)
    const bow = act.phase === 'bow' ? Math.sin(Math.PI*clamp((act.now-act.start-DURATION)/1.52)) : 0
    const movement = act.phase === 'waltz' ? lift*(1+0.16*final)*ease((BEATS-beat)/1.52) : 0
    const accent = act.pulseStrength
    const toe = Math.sin(foot*Math.PI)*(strong ? 1 : 0.54)
    const sway = Math.sin(bar)
    const turn = (offset: number) => {
      if (act.phase !== 'waltz' || act.beats < act.entry + 1.5) return 0
      const u = (beat+offset)%12
      // Only start complete turns, never enter one halfway through a Lift.
      return beat-u+9 >= act.entry+1.5 ? TAU*ease((u-9)/2.75) : 0
    }
    const spring = act.spring * lift
    const bop = 0.009*Math.sin(phase - 0.37) - 0.01*accent
    const rise = lift*0.226
    const liveScale = frame.layout.kind === 'desktop' ? 0.92 : 1
    const tea = pot.root, brush = broom.root
    tea.position.set(0.166 + movement*0.062*sway, 0.011 + rise + bop +
      movement*(0.057*toe+0.026*Math.cos(bar)) + 0.025*spring - 0.042*bow,
      0.04 + movement*0.076*Math.cos(bar))
    tea.rotation.set(0.076+0.064*sway*movement+0.36*bow, 0.14+0.14*Math.sin(bar*0.5)+
      0.27*movement*Math.cos(bar)+turn(0), -0.118+0.038*Math.cos(bar)-movement*(0.24*sway+0.11*toe), 'YXZ')
    const stretch = 1+0.022*Math.sin(phase)-0.055*accent + 0.143*spring
    tea.scale.set(1/Math.sqrt(stretch),stretch,1/Math.sqrt(stretch)).multiplyScalar(liveScale)
    const lidHop = Math.sin(Math.PI*clamp(foot*1.74)) * (strong ? 1 : 0.12)
    pot.lid.position.y = (0.006+0.038*movement)*lidHop+0.014*spring
    pot.lid.rotation.z = -lidHop*(0.09+0.23*movement)
    brush.position.set(-0.219+0.021*Math.sin(bar*0.5) + movement*0.052*sway,
      0.014+0.82*rise + bop + movement*(0.056*toe-0.052*Math.cos(bar)) - 0.028*bow, -movement*0.074*Math.cos(bar))
    brush.rotation.set(0.05+0.14*movement*Math.cos(bar)+0.4*bow, -0.25 - turn(3)+0.37*sway,
      -0.171 + 0.074*Math.cos(bar*0.5) + movement*(0.34*sway-0.13*toe), 'YXZ')
    const length = 1+0.012*Math.cos(phase)-0.036*accent+0.086*spring
    brush.scale.set(1/length,length,1/length).multiplyScalar(liveScale*0.883)
    broom.bristles.rotation.z = 0.18*movement*Math.cos(bar) + accent*Math.sin(phase*3)*0.19
    broom.bristles.scale.set(1+0.13*accent + 0.12*spring, 1-0.041*accent,1+0.1*accent)
    pot.material.uniforms.uFlash.value = broom.material.uniforms.uFlash.value =
      act.flash*0.76 + accent*(0.043 + movement*0.048)

    for (let i=0; i<this.shadows.length; i++) {
      const shadow = this.shadows[i]
      shadow.visible = frame.layout.kind === 'desktop'
      if (!shadow.visible) continue
      const p = i ? brush.position : tea.position
      shadow.position.set(p.x+(i ? -0.057 : 0.036),frame.layout.p.y-place.p.y,p.z+0.006)
      shadow.material.uniforms.uHeight.value = lift
    }
    // Animate the steam from the actual nozzle, including all parent pivots,
    // instead of spawning a detached effect during a pirouette.
    tea.updateMatrix()
    pot.pivot.updateMatrix()
    this.outlet.copy(spout).applyMatrix4(pot.pivot.matrix).applyMatrix4(tea.matrix)
    for (let i=0; i<this.steam.length; ++i) {
      const arc = this.steam[i]
      arc.mesh.visible = lift > 0.21
      if (!arc.mesh.visible) continue
      arc.draw(this.eye, (i ? 0.026 : 0.054)*ease((lift-0.21)/0.79), (u,p) => {
        const a = 11.6*u - bar*0.86 + i*0.79
        const w = Math.sin(Math.PI*u)
        p.copy(this.outlet)
        p.x += 0.068*(1-Math.exp(-7*u)) - 0.204*u*u + w*Math.sin(a)*(0.049+i*0.01)
        p.y += (0.275-i*0.025)*u + w*Math.sin(a+1.5)*0.009
        p.z += Math.cos(a)*w*0.056
      })
    }
    for (let i=0; i<this.skirts.length; ++i) {
      const arc = this.skirts[i]
      arc.mesh.visible = movement > 0.04
      if (!arc.mesh.visible) continue
      arc.draw(this.eye,(i ? 0.024 : 0.061)*movement,(u,p)=>{
        const a = 5.32*u - bar + 0.23*i
        const r = 0.311 + u*0.115 - i*0.041
        p.set(Math.cos(a)*r, rise - 0.231 + u*0.26 + 0.03*i +
          0.061*Math.cos(a+0.4) + 0.018*toe, Math.sin(a)*r*0.62 - 0.049)
      })
    }
    this.beats.update(out,this.eye)
  }
}
