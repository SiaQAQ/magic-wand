import {
  BufferGeometry, CatmullRomCurve3, DataTexture, DoubleSide, Float32BufferAttribute, LatheGeometry,
  LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp } from '../core/types'
import { surfaceMaps } from './art'

export function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// A tile of palette-knife stamps. RG carry distinct pigment mixtures.
// BA are signed relief derivatives, baked once to avoid extra XR texture taps.
export function impastoMap() {
  const size = 512, mask = size - 1
  const pixels = new Uint8Array(size * size * 4)
  const relief = new Float32Array(size * size)
  const random = seeded(5409)
  const index = (x: number, y: number) => (y & mask) * size + (x & mask)
  for (let i = 0; i < size * size; ++i) {
    pixels[i * 4] = random() * 50 + 89
    pixels[i * 4 + 1] = 128
  }
  for (let stroke = 0; stroke < 1300; ++stroke) {
    const cx = random() * size, cy = random() * size
    const scale = stroke < 375 ? 1 : stroke < 890 ? 0.62 : 0.25
    const length = (11 + random() * 23) * scale
    const width = (4 + random() * 15) * scale
    const a = 0.85 * Math.sin(cy * Math.PI / 87 + Math.cos(cx / 34) * 1.4) + (random() - 0.5) * 2.4
    const c = Math.cos(a), s = Math.sin(a)
    const extent = Math.ceil(length + width + 2)
    const shade = 0.16 + random() * 0.72
    const mix = random()
    const thick = random() * 0.5 + 0.25
    const chop = (random() - 0.5) * 0.48
    const curved = (random() - 0.5) * 0.51
    for (let yy = -extent; yy <= extent; yy++) {
      for (let xx = -extent; xx <= extent; xx++) {
        const u = (xx * c + yy * s) / length
        if (Math.abs(u) > 1.26) continue
        const line = -xx * s + yy * c + curved * width * (u * u - 0.4)
        const v = line / width
        if (Math.abs(v) > 1.12) continue
        const ridges = 0.55 * Math.cos(line * 1.18) + 0.45 * Math.sin(line * 2.08)
        const cut = Math.max(Math.abs(v) + 0.11 * u, Math.abs(u + v * chop) + 0.1 * (v * v + ridges))
        const edge = 1 - cut + (random() - 0.5) * 0.074
        if (edge < 0) continue
        const i = index(Math.floor(cx + xx), Math.floor(cy + yy))
        const amount = clamp(edge * 8 + 0.38)
        const height = thick * (0.75 + 0.11 * ridges + 0.095 * v + (edge < 0.16 ? 0.32 : 0))
        const tint = shade + 0.108 * v + 0.042 * ridges + 0.07 * (random() - 0.5)
        pixels[i * 4] += (clamp(tint) * 255 - pixels[i * 4]) * amount
        pixels[i * 4 + 1] += (mix * 255 - pixels[i * 4 + 1]) * amount
        relief[i] += (height - relief[i]) * amount
      }
    }
  }
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const i = index(x, y)
      const dx = relief[index(x + 1, y)] - relief[index(x - 1, y)]
      const dy = relief[index(x, y + 1)] - relief[index(x, y - 1)]
      pixels[4 * i + 2] = clamp(0.5 + dx) * 255
      pixels[4 * i + 3] = clamp(0.5 + dy) * 255
    }
  }
  const map = new DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export const paintExit = `
  gl_FragColor = sRGBTransferEOTF(vec4(clamp(col, 0., 1.), opacity));
  #include <colorspace_fragment>
`

export const pigments = { iron: 0, bronze: 1, gold: 2, wood: 3, mint: 4, ivory: 5, violet: 6, cast: 7, worn: 8, cobalt: 9, straw: 10, ivoryPaper: 11, velvet: 12 }
type Pigment = keyof typeof pigments
export function paintMaterial(map: DataTexture) {
  return new ShaderMaterial({
    uniforms: { ...surfaceMaps, uPaint: { value: map }, uHeat: { value: 0 }, uFlash: { value: 0 }, uMist: { value: 0 } },
    side: DoubleSide,
    vertexShader: `
      attribute float pigment;
      varying vec3 vNormal, vPoint, vWorld;
      varying vec2 vUv;
      varying float vPigment;
      void main(){
        vNormal = normalize((vec4(normalMatrix * normal,0.) * viewMatrix).xyz);
        vPoint = position;
        vUv = uv;
        vPigment = pigment;
        vWorld = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D uPaint;
      uniform sampler2D uPot, uPotN, uWood, uWoodN;
      uniform sampler2D uCobalt, uCobaltN, uStraw, uStrawN;
      uniform float uPotWeight, uWoodWeight, uNormalScale, uCobaltWeight, uStrawWeight;
      uniform float uHeat, uFlash, uMist;
      varying vec3 vNormal, vPoint, vWorld;
      varying vec2 vUv;
      varying float vPigment;
      vec3 palette(vec3 dark, vec3 mid, vec3 light, float t) {
        return mix(mix(dark,mid,smoothstep(0.,0.54,t)), light, smoothstep(.49,1.,t));
      }
      // Reconstruct tangent space from the actual paint UVs after deforming
      // and scaling the lathe. OpenGL normals use the green channel as +Y.
      vec3 impastoNormal(vec3 n, vec2 st, vec3 sampleN, float weight) {
        vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
        vec2 tx = dFdx(st), ty = dFdy(st);
        vec3 t = cross(dy,n)*tx.x + cross(n,dx)*ty.x;
        vec3 b = cross(dy,n)*tx.y + cross(n,dx)*ty.y;
        t *= inversesqrt(max(dot(t,t),1e-18));
        b *= inversesqrt(max(dot(b,b),1e-18));
        vec3 m = sampleN*2.-1.;
        return normalize(n*max(.35,m.z) + uNormalScale*weight*(t*m.x+b*m.y));
      }
      void main(){
        vec3 n = normalize(vNormal);
        if (!gl_FrontFacing) n=-n;
        vec3 eye = normalize(cameraPosition - vWorld);
        vec3 lamp = normalize(vec3(-.69,.75,.49));
        float id = vPigment;
        vec2 uv0 = vUv;
        bool iron = id < .5 || (id > 6.5 && id < 8.5);
        if(id < .5) uv0 = vec2(vUv.x * 2.+.16, vPoint.y * 1.72+.05);
        if(id > 2.5 && id < 3.5) uv0 = vec2(vUv.x, vPoint.y * 2.16+.4);
        if(id > 8.5 && id < 9.5) uv0 = vUv * vec2(1.0,0.70) + vec2(.15,.16);
        vec4 paint = texture2D(uPaint, uv0);
        vec4 fine = texture2D(uPaint, uv0 * vec2(3.12,3.8) + .29);
        float relief = dot(paint.ba - .5, vec2(-.52, .45)) + dot(fine.ba - .5, vec2(-.2,.15));
        float grain = paint.r - .5 + (fine.r - .5) * .27;
        vec3 base = vec3(0.);
        if (iron && uPotWeight > 0.) {
          base = sRGBTransferOETF(texture2D(uPot,uv0)).rgb;
          n = impastoNormal(n,uv0,texture2D(uPotN,uv0).rgb,uPotWeight);
        } else if (id > 2.5 && id < 3.5 && uWoodWeight > 0.) {
          base = sRGBTransferOETF(texture2D(uWood,uv0)).rgb;
          n = impastoNormal(n,uv0,texture2D(uWoodN,uv0).rgb,uWoodWeight);
        }
        else if (id > .5 && id < 2.5 && uWoodWeight>0.) {
          n = impastoNormal(n,uv0,texture2D(uWoodN,uv0).rgb,.55*uWoodWeight);
        } else if (id > 8.5 && id < 9.5 && uCobaltWeight>0.) {
          base = sRGBTransferOETF(texture2D(uCobalt,uv0)).rgb;
          n = impastoNormal(n,uv0,texture2D(uCobaltN,uv0).rgb,.91*uCobaltWeight);
        } else if (id > 9.5 && id < 10.5 && uStrawWeight>0.) {
          base = sRGBTransferOETF(texture2D(uStraw,uv0)).rgb;
          n = impastoNormal(n,uv0,texture2D(uStrawN,uv0).rgb,uStrawWeight);
        }
        float rim = pow(1. - clamp(dot(eye, n),0.,1.), 2.7);
        float diffuse = dot(n,lamp);
        float t = .395 + .334*diffuse + grain*.4 + relief*.47;
        float gleam = pow(max(0.,dot(n,normalize(lamp + eye))), 17.);
        float spec = smoothstep(.48,.97,gleam + grain*.78 + relief*.54);
        vec3 col;
        if (iron) {
          // Keep the black-blue pigment recognisable. Model the relief and
          // grazing highlights with the same normal map on every casting.
          vec3 stock = vec3(.145,.159,.178) * (1. + grain*.34 + relief*.43);
          vec3 ironBase = mix(stock,base,uPotWeight);
          float broad = .74 + .51*diffuse + .19*max(0.,n.y);
          col = ironBase * broad;
          col += vec3(.14,.155,.17)*gleam + vec3(.115,.121,.125)*spec;
          col += vec3(.036,.065,.078)*max(0.,n.y) + vec3(.035,.024,.016)*max(0.,-n.y);
          if (id > 7.5) col += vec3(.132,.088,.044)*(.54+max(0.,diffuse));
          if (id < .5) col *= 1.-.24*smoothstep(.285,.33,vPoint.y);
          col = mix(col,vec3(.54,.116,.047)+vec3(.7,.39,.082)*(t+grain*.36),uHeat);
        } else if (id < 2.5) {
          bool gold = id > 1.5;
          float k = t + .14*spec + (gold ? .15 : .006) + .07*sin(n.y*13.);
          col = palette(vec3(.136,.068,.061), gold ? vec3(.774,.471,.131) : vec3(.51,.237,.104),
            vec3(1.,.907,.582), k);
          col *= .885 + paint.r*.195;
          col += spec*vec3(.24,.246,.21);
        } else if (id < 3.5) {
          float ring = sin(vUv.x*126.+.92*sin(vPoint.y*39.)+paint.r*3.);
          col = palette(vec3(.104,.048,.045),vec3(.36,.159,.077),vec3(.806,.475,.192), t+.073*ring);
          vec3 walnut = base*vec3(.74,.634,.62)*(.76+.57*diffuse)+vec3(.14,.099,.063)*gleam;
          col = mix(col,walnut,uWoodWeight*.91);
        } else if (id < 4.5) {
          col = palette(vec3(.008,.258,.278),vec3(.043,.704,.591),vec3(.657,1.,.821),.055+t);
        } else if (id < 5.5) {
          col = palette(vec3(.791,.38,.07),vec3(1.,.789,.207),vec3(1.,.995,.795),.35+t);
        } else if(id < 6.5) {
          col = palette(vec3(.218,.075,.36),vec3(.621,.297,.849),vec3(.934,.776,1.),.18+t);
        } else {
          if (id < 9.5) {
            vec3 clay = mix(vec3(.086,.219,.534)*(.89+.39*grain),base,uCobaltWeight);
            col = clay*(.74+.54*diffuse)+vec3(.009,.014,.028);
            col += vec3(.24,.265,.29)*(0.51*gleam + 0.79*spec);
            col += vec3(.035,.07,.131)*max(0.,n.y);
          } else if (id < 10.5) {
            vec3 straw = mix(vec3(.776,.516,.191)*(.89+.48*grain),base,uStrawWeight);
            col = straw*(.83+.41*diffuse)+vec3(.098,.063,.035)*gleam;
            col *= .93 + .07*cos(vUv.x*82.+vUv.y*1.9);
          } else if (id < 11.5) {
            col = palette(vec3(.416,.242,.112), vec3(.919,.728,.436),vec3(1.,.945,.717),t+.063);
          } else col = vec3(.098,.068,.07)*(.88+.34*t);
        }
        col += rim*(iron ? mix(vec3(.116,.153,.177),vec3(.19,.168,.135),.5-.46*n.x)
                           : mix(vec3(.105,.25,.32),vec3(.42,.263,.102),.5-.46*n.x));
        col += vec3(.97,.82,.427)*(uFlash*.39+.11*max(0.,relief));
        col = mix(col,vec3(.56,.275,.856),uMist*.28);
        float opacity = 1.;
        ${paintExit}
      }`,
  })
}

type XYZ = [number, number, number]
export class Sculpture {
  private parts: BufferGeometry[] = []

  add(g: BufferGeometry, color: Pigment, p: XYZ = [0, 0, 0]) {
    if (color === 'cast' || color === 'worn') {
      // Preserve a similar stroke size on a curved handle, a lip and a rivet.
      const uv = g.getAttribute('uv')
      const hoop = g instanceof TorusGeometry
      const sx = hoop ? 2 : g instanceof TubeGeometry ? 0.72 : 0.36
      const sy = hoop ? 0.19 : g instanceof TubeGeometry ? 0.32 : 0.22
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * sx + 0.23 + p[0], uv.getY(i) * sy + 0.35 + p[1])
      }
    }
    g.translate(...p)
    const geom = g.index ? g.toNonIndexed() : g
    const count = geom.getAttribute('position').count
    if (!geom.getAttribute('uv')) geom.setAttribute('uv', new Float32BufferAttribute(new Float32Array(count * 2), 2))
    geom.setAttribute('pigment', new Float32BufferAttribute(new Float32Array(count).fill(pigments[color]), 1))
    this.parts.push(geom)
    return this
  }

  lathe(rows: [number, number][], color: Pigment, count = 48, warp = 0) {
    const g = new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)), count)
    if (warp) {
      const pos = g.getAttribute('position')
      for (let i = 0; i < pos.count; ++i) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        const a = Math.atan2(x, z)
        const r = 1 + warp * (Math.cos(a * 3 + y * 8) * 0.6 + Math.sin(a * 7 - y * 4) * 0.36)
        pos.setXYZ(i, x * r, y + Math.sin(a * 4) * warp * 0.05, z * r)
      }
      g.computeVertexNormals()
    }
    return this.add(g, color)
  }

  bead(p: XYZ, size: XYZ, color: Pigment, tilt = 0, segments = 12) {
    const g = new SphereGeometry(1, segments, Math.max(5, Math.floor(segments * 0.67)))
    g.scale(...size).rotateZ(tilt)
    return this.add(g, color, p)
  }

  hoop(p: XYZ, size: number, width: number, color: Pigment, horizontal = true, count = 48) {
    const g = new TorusGeometry(size, width, 7, count)
    if (horizontal) g.rotateX(Math.PI / 2)
    return this.add(g, color, p)
  }

  curl(path: XYZ[], width: number, color: Pigment, count = 18, sides = 8) {
    const curve = new CatmullRomCurve3(path.map(v => new Vector3(...v)))
    const g = new TubeGeometry(curve, count, width, sides)
    return this.add(g, color)
  }

  mesh(material: ShaderMaterial) {
    const geo = mergeGeometries(this.parts, false)
    this.parts.length = 0
    return new Mesh(geo, material)
  }
}
