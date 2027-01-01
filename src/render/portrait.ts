import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial,
  type DataTexture,
} from 'three'
import { portraitAt } from '../core/stage'
import { clamp } from '../core/types'
import type { Result } from '../core/engine'
import type { Expression } from '../act/performance'
import { catMap } from './art'
import { paintMaterial, Sculpture } from './paint'

// A mitred frame in relief. Inner liner, stepped gilt moulding and four
// pairs of carved volutes share one draw call, including the corner shells.
function frameGeometry(map: DataTexture) {
  const s = new Sculpture()
  const bevel = (lo: number, hi: number, z0: number, z1: number, pigment: 'wood'|'gold'|'bronze'|'velvet') => {
    const pos: number[] = [], uv: number[] = []
    for (let i=0; i<4; i++) {
      const a=i*Math.PI/2, c=Math.cos(a), d=Math.sin(a)
      for (const [k,v] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]) {
        const h = v ? hi : lo
        pos.push((k*c-d)*h,(k*d+c)*h, v ? z1 : z0)
        uv.push((k+1)*0.46,v*0.095 + 0.153*i)
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new Float32BufferAttribute(uv,2))
    g.computeVertexNormals()
    s.add(g,pigment)
  }
  bevel(0.223,0.228,0.002,0.012,'velvet')
  bevel(0.228,0.235,0.012,0.017,'gold')
  bevel(0.235,0.241,0.017,0.009,'bronze')
  bevel(0.241,0.252,0.009,0.014,'wood')
  bevel(0.252,0.268,0.014,0.032,'gold')
  bevel(0.268,0.276,0.032,0.026,'bronze')
  bevel(0.276,0.28,0.026,0.014,'wood')
  bevel(0.28,0.284,0.014,0.018,'gold')
  bevel(0.284,0.2841,0.018,-0.027,'bronze')
  for (let i=0; i<4; i++) {
    const a=i*Math.PI/2, c=Math.cos(a), d=Math.sin(a)
    const xy = (x:number,y:number,z:number): [number,number,number] => [c*x-d*y,d*x+c*y,z]
    const rosette = (x:number,y:number,size:number) => {
      for (let j=0;j<7;++j) {
        const t=j*2*Math.PI/7
        s.bead(xy(x+size*Math.cos(t),y+size*Math.sin(t),0.036),
          [size*0.854,size*0.47,0.005], 'gold',a+t,6)
      }
      s.bead(xy(x,y,0.04),[size*0.69,size*0.69,0.007],'bronze',0,8)
    }
    rosette(0.255,0.255,0.017)
    for (const k of [-1,1]) {
      s.curl([xy(0.254,0.26,0.034),xy(0.27,0.275,0.034),
        xy(k>0?0.212:0.285,k>0?0.285:0.212,0.032),
        xy(k>0?0.177:0.268,k>0?0.268:0.177,0.034),
        xy(k>0?0.196:0.252,k>0?0.252:0.196,0.033),
        xy(k>0?0.204:0.266,k>0?0.266:0.204,0.036)],0.005,'gold',14,5)
      s.curl([xy(k*0.006,0.27,0.033),xy(k*0.045,0.284,0.033),xy(k*0.082,0.269,0.034),
        xy(k*0.12,0.264,0.031),xy(k*0.106,0.251,0.031)],0.0045,'gold',12,5)
      for (let p=0;p<3;p++) {
        const x=k*(0.047+p*0.024)
        s.bead(xy(x,0.262-p*0.004,0.03),[0.016,0.0055,0.006],p===1?'bronze':'gold',a-k*0.42,6)
      }
    }
    const crest = i===0 ? 1.4 : 0.87
    for (let j=-3;j<=3;j++) {
      const angle = j*0.353, r=0.024*crest
      s.bead(xy(r*Math.sin(angle),0.262 + r*Math.cos(angle),0.033),
        [0.0075*crest,(0.015 - Math.abs(j)*0.0014)*crest,0.007],j%2?'bronze':'gold',a-angle,7)
    }
    s.bead(xy(0,0.264,0.041),[0.017,0.02,0.009],'gold',a,8)
    s.bead(xy(0,0.264,0.05),[0.01,0.014,0.008],'cobalt',a,9)
    for (let j=-8;j<=8;j++) s.bead(xy(j*0.025,0.237,0.015),[0.0039,0.0039,0.0036],'gold',0,5)
  }
  return s.mesh(paintMaterial(map))
}

function canvasArt() {
  const m = new ShaderMaterial({
    uniforms: { uArt:catMap, uFrom:{value:0}, uTo:{value:0}, uFade:{value:1}, uWarm:{value:0} },
    vertexShader:`
      varying vec2 vUV;
      void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      uniform sampler2D uArt;
      uniform float uFrom,uTo,uFade,uWarm;
      varying vec2 vUV;
      vec3 cell(float n) {
        vec2 tile=vec2(mod(n,3.),1.-floor(n/3.));
        vec2 st=(tile+mix(vec2(.012),vec2(.988),vUV))/vec2(3.,2.);
        return texture2D(uArt,st).rgb;
      }
      void main() {
        vec2 edge=min(vUV,1.-vUV);
        float shadow=smoothstep(.0,.049,min(edge.x,edge.y));
        vec3 col=mix(cell(uFrom),cell(uTo),uFade)*(.60+.44*shadow);
        gl_FragColor=vec4(col*(1.+uWarm*vec3(.22,.16,.08)),1.);
        #include <colorspace_fragment>
      }
    `,
  })
  return new Mesh(new PlaneGeometry(0.45,0.45),m)
}

function backing() {
  const mat = new ShaderMaterial({
    transparent:true, depthWrite:false, blending:NormalBlending, side:DoubleSide,
    vertexShader:`
      varying vec2 vUV;
      void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 vUV;
      void main(){
        vec2 d=max(abs(vUV-.5)-.38,0.);
        float shade=.56*exp(-dot(d,d)*335.);
        gl_FragColor=vec4(.016,.008,.004,shade);
        #include <colorspace_fragment>
      }
    `,
  })
  return new Mesh(new PlaneGeometry(0.704,0.704),mat)
}

export class CatPortrait {
  root = new Group()
  private frame
  private panel = canvasArt()
  private shadow = backing()
  private to: Expression = 0
  private changeTime = -Infinity
  private swing = new Group()

  constructor(map: DataTexture) {
    this.frame = frameGeometry(map)
    this.shadow.position.set(0.018,-0.021,-0.029)
    this.swing.add(this.frame,this.panel,this.shadow)
    this.root.add(this.swing)
  }

  reset() {
    this.to = 0
    this.changeTime = -Infinity
    const u=this.panel.material.uniforms
    u.uFrom.value = u.uTo.value = 0
  }

  update({act,frame}: Result) {
    const placement=portraitAt(frame.layout)
    this.root.position.copy(placement.p)
    this.root.rotation.y=placement.yaw
    this.root.visible=!!catMap.value
    const u=this.panel.material.uniforms
    if (this.to!==act.expression) {
      this.changeTime=act.now
      this.to=act.expression
      u.uFrom.value = u.uFade.value > 0.45 ? u.uTo.value : u.uFrom.value
      u.uTo.value = this.to
    }
    const k=clamp((act.now-this.changeTime)/(this.to===2 ? 0.16 : 0.29))
    u.uFade.value=k*k*(3-2*k)
    u.uWarm.value=this.to===0?0:act.pulseStrength*0.75+act.flash
    const phase=act.pulse*Math.PI*2
    const surprise=this.to===2?Math.sin(k*Math.PI):0
    const applause=this.to===5?1:0
    const size = 1 + 0.035*act.pulseStrength + 0.036*surprise + 0.026*act.spring
    const angle=0.061 + (0.014+0.026*applause)*Math.sin(phase*0.5)+0.029*surprise
    this.swing.scale.setScalar(frame.layout.kind === 'desktop' ? size * 0.884 : size)
    this.swing.position.set(0.24*Math.sin(angle),0.007*act.pulseStrength + 0.009*applause*Math.sin(phase*2),0)
    this.swing.rotation.z=angle
    this.frame.material.uniforms.uFlash.value = act.flash*0.57+act.pulseStrength*(0.07+applause*0.45)
  }
}
