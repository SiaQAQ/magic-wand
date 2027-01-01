import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, NormalBlending,
  ShaderMaterial, Vector3,
} from 'three'
import { tuning } from '../config'
import { clamp, mix } from '../core/types'
import type { Result } from '../core/engine'
import { brushMaps } from './art'

const hues = {
  gold: ['#a74b13', '#f5c249', '#fff2b0'],
  sky: ['#186c9d', '#4ab8ff', '#d2f6ff'],
  mint: ['#08766e', '#38dcba', '#c4ffe4'],
  violet: ['#5520ad', '#b469ff', '#f4ccff'],
  amber: ['#bc330e', '#ff7725', '#ffdb72'],
}
export type Hue = keyof typeof hues

export function brushMaterial(hue: Hue) {
  const tones = hues[hue].map(hex => new Color(hex).convertLinearToSRGB())
  return new ShaderMaterial({
    uniforms: {
      ...brushMaps, uLow: { value: tones[0] }, uMid: { value: tones[1] }, uHigh: { value: tones[2] },
      uStart: { value: 0 }, uLength: { value: 1 }, uRow: { value: 0 }, uDry: { value: 0 },
    },
    // The paint is opaque. Dry brush is cut out of its edges, never an
    // additive veil over the room. Surviving fragments always write alpha 1.
    blending: NormalBlending, transparent: false, depthWrite: true, side: DoubleSide,
    vertexShader: `
      varying vec2 vPaint;
      void main(){
        vPaint=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 vPaint;
      uniform vec3 uLow, uMid, uHigh;
      uniform float uStart, uLength, uRow, uDry;
      uniform bool uBrushReady;
      uniform sampler2D uBrush;
      float rnd(float n){return fract(sin(n*15.219)*2383.987);}
      float stripe(float d,float w){return 1.-smoothstep(w*.27,w,abs(d));}
      void main(){
        float x=vPaint.x;
        float y=vPaint.y + .071*sin(x*19.+vPaint.y*2.) + .033*cos(43.*x-4.*vPaint.y);
        float thread=floor(y*43.);
        float rough=rnd(thread+floor(x*4.+rnd(thread))*53.);
        float edge=abs(y), grain=1.;
        if (uBrushReady) {
          float u=clamp((x-uStart)/uLength,0.,1.);
          float v = .5+y*(uRow>1.5 ? .451 : .365);
          vec2 uv0 = vec2(mix(.044,.938,u),1.-(uRow+v)*.25);
          vec4 bristle=texture2D(uBrush,uv0);
          if(uDry>.02) bristle=mix(bristle,texture2D(uBrush,uv0-vec2(0.,.25)),uDry);
          float core=uRow>1.5 ? .092 : mix(.48,.255,uDry);
          if (edge>core && bristle.a < .46) discard;
          grain=clamp(1.0-(1.-bristle.r)*.46, .71,1.);
        } else {
          float cut=.72+.04*sin(x*33.)+.19*rough;
          if(edge>cut && (edge>.966 || rough<.64)) discard;
          if(edge>.59 && edge<.686 && rough<.31) discard;
        }
        float comb = sin(y*49.+x*14.+sin(x*33.))*0.5+0.5;
        float knife = .5+.5*sin(y*15.+x*2.7+.28*sin(x*36.));
        float smear=.53+.44*sin(9.*x+3.1*y+sin(25.*x)*.31);
        vec3 col=mix(uLow,uMid,.49+.4*knife+.21*rough);
        col=mix(col,uHigh,.084+.127*comb+.64*stripe(y+.27,.238)*smear+.68*stripe(y-.41,.149)*(1.-smear));
        col=mix(col,uLow,.38*stripe(y+.58,.093)+.27*stripe(y-.17,.064));
        col = col*grain+vec3(.089,.078,.04)*comb*rough+vec3(.049,.041,.018);
        gl_FragColor=sRGBTransferEOTF(vec4(clamp(col,0.,1.),1.));
        #include <colorspace_fragment>
      }
    `,
  })
}

export class Ribbon {
  mesh: Mesh<BufferGeometry, ShaderMaterial>
  private pos: BufferAttribute
  private uv: BufferAttribute
  private previous = new Vector3()
  private normal = new Vector3()
  private tangent = new Vector3()
  private view = new Vector3()
  private count = 0

  constructor(capacity: number, hue: Hue) {
    const g = new BufferGeometry()
    this.pos = new BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(DynamicDrawUsage)
    this.uv = new BufferAttribute(new Float32Array(capacity * 4), 2).setUsage(DynamicDrawUsage)
    const indices = []
    for (let i = 0; i < capacity - 1; ++i) {
      const k = i * 2
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    }
    g.setAttribute('position', this.pos)
    g.setAttribute('uv', this.uv)
    g.setIndex(indices)
    g.setDrawRange(0, 0)
    this.mesh = new Mesh(g, brushMaterial(hue))
    this.mesh.frustumCulled = false
  }

  begin() { this.count = 0 }

  pair(p: Vector3, prev: Vector3, next: Vector3, eye: Vector3, width: number, distance: number) {
    this.tangent.subVectors(next, prev).normalize()
    this.view.subVectors(eye, p).normalize()
    this.normal.crossVectors(this.tangent, this.view)
    if (this.normal.lengthSq() < 0.0001) {
      if (this.count) this.normal.copy(this.previous)
      else this.normal.set(0, 1, 0)
    }
    this.normal.normalize()
    if (this.count) {
      if (this.normal.dot(this.previous) < 0) this.normal.negate()
      this.normal.lerp(this.previous, 0.18).normalize()
    }
    this.previous.copy(this.normal)
    const n = this.normal.multiplyScalar(width * 0.5)
    const k = this.count++ * 2
    this.pos.setXYZ(k, p.x - n.x, p.y - n.y, p.z - n.z)
    this.pos.setXYZ(k + 1, p.x + n.x, p.y + n.y, p.z + n.z)
    this.uv.setXY(k, distance, -1)
    this.uv.setXY(k + 1, distance, 1)
  }

  end() {
    this.mesh.visible = this.count >= 2
    this.mesh.geometry.setDrawRange(0, Math.max(0, (this.count - 1) * 6))
    this.pos.needsUpdate = this.uv.needsUpdate = true
    const u = this.mesh.material.uniforms
    u.uStart.value = this.uv.getX(0)
    u.uLength.value = Math.max(0.001, this.uv.getX(Math.max(0, 2 * this.count - 1)) - u.uStart.value)
  }
}

export class WandTrail {
  private capacity = 144
  private ribbon = new Ribbon(this.capacity, 'gold')
  private points = Array.from({ length: this.capacity }, () => ({ p: new Vector3(), time: 0, width: 0, d: 0 }))
  private first = 0
  private size = 0
  private distance = 0
  private gap = true
  private lastTip = new Vector3()
  private lastTipAt = -Infinity
  get mesh() { return this.ribbon.mesh }
  get samples() { return this.size }

  reset() {
    this.first = this.size = this.distance = 0
    this.gap = true
    this.lastTipAt = -Infinity
    this.mesh.visible = false
  }

  private at(i: number) { return this.points[(this.first + i) % this.capacity] }
  private shift() {
    this.first = (this.first + 1) % this.capacity
    --this.size
  }

  draw(out: Result) {
    const { frame, wand } = out
    const t = frame.t
    const cfg = tuning.paint
    while (this.size && t - this.at(0).time > cfg.lifetime) this.shift()
    if (out.breakTrail || out.calibration.active || !wand) {
      this.gap = true
      this.lastTipAt = -Infinity
    } else if (wand.feedbackSpeed > cfg.startSpeed) {
      if (this.size && (this.gap || t - this.at(this.size - 1).time > 0.16)) {
        this.first = this.size = this.distance = 0
      }
      const width = mix(cfg.minWidth, cfg.maxWidth, 1 - Math.exp(-wand.feedbackSpeed * cfg.speedGain))
      // Start on the last stationary tip. Even a single fast frame now
      // produces a visible strip without ever joining two tracking runs.
      if (!this.size && t > this.lastTipAt && t - this.lastTipAt <= tuning.input.maxFrameGap) {
        const seed = this.at(this.size++)
        seed.p.copy(this.lastTip)
        seed.time = this.lastTipAt
        seed.width = width
        seed.d = this.distance = 0
      }
      const prev = this.size ? this.at(this.size - 1) : null
      const d = prev ? prev.p.distanceTo(wand.tip) : 0
      if (!prev || d > 0.0014) {
        if (this.size >= this.capacity) this.shift()
        const point = this.at(this.size++)
        point.time = t
        point.d = this.distance += d
        point.width = prev ? mix(prev.width, width, 0.54) : width
        point.p.copy(wand.tip)
      }
      this.gap = false
    }
    if (wand && !out.breakTrail && !out.calibration.active) {
      this.lastTip.copy(wand.tip)
      this.lastTipAt = t
    }
    const r = this.ribbon
    const widthRatio = this.size ? this.at(this.size - 1).width / cfg.maxWidth : 0
    r.mesh.material.uniforms.uDry.value = clamp((widthRatio - 0.63) * 3.1)
    r.begin()
    for (let i = 0; i < this.size; ++i) {
      const point = this.at(i)
      const life = clamp(1 - (t - point.time) / cfg.lifetime)
      const brush = clamp((point.d - this.at(0).d) / 0.068)
      const terminal = clamp((this.distance - point.d) / 0.037)
      const width = point.width * 1.26 * Math.sqrt(brush) * life ** 0.59 * (0.39 + 0.61 * terminal)
      r.pair(point.p, this.at(Math.max(0, i - 1)).p, this.at(Math.min(this.size - 1, i + 1)).p,
        frame.head.p, width, point.d)
    }
    r.end()
  }
}

export class PaintArc {
  readonly ribbon: Ribbon
  private points: Vector3[]
  private count: number
  constructor(hue: Hue, count = 54) {
    this.count = count
    this.ribbon = new Ribbon(count, hue)
    this.ribbon.mesh.material.uniforms.uRow.value = hue === 'amber' ? 1 : 2
    this.points = Array.from({ length: count }, () => new Vector3())
  }
  get mesh() { return this.ribbon.mesh }
  draw(eye: Vector3, width: number, generate: (u: number, p: Vector3) => void, taper = 0.48) {
    this.ribbon.begin()
    const last = this.count - 1
    for (let i = 0; i <= last; ++i) generate(i / last, this.points[i])
    let d = 0
    for (let i = 0; i <= last; ++i) {
      const u = i / last, p = this.points[i]
      const prev = this.points[Math.max(0, i - 1)]
      const next = this.points[Math.min(i + 1, last)]
      d += p.distanceTo(prev)
      this.ribbon.pair(p, prev, next, eye, width * Math.pow(Math.sin(Math.PI * u), taper) *
        (0.95 - 0.09 * Math.cos(13.6 * u)), d)
    }
    this.ribbon.end()
  }
}
