import { BufferGeometry, Float32BufferAttribute, Group, LatheGeometry, Vector2, type ShaderMaterial } from 'three'
import { Sculpture } from './paint'

// A raised, hammered four-point star with a ridged centre.
export function star(size: number, height = 1.4) {
  const pos: number[] = []
  const point = (i: number) => {
    const a = i * Math.PI / 4
    const r = i % 2 === 0 ? size : size * 0.235
    return [Math.cos(a) * r, Math.sin(a) * r * height, 0]
  }
  for (let i = 0; i < 8; ++i) pos.push(0, 0, size * 0.24, ...point(i), ...point(i + 1))
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export function cauldronShell(material: ShaderMaterial) {
  const s = new Sculpture()
  s.lathe([
    [0.002, 0.044], [0.098, 0.044], [0.135, 0.055], [0.179, 0.077],
    [0.213, 0.114], [0.235, 0.155], [0.241, 0.195], [0.236, 0.231],
    [0.222, 0.264], [0.196, 0.304], [0.19, 0.321], [0.196, 0.348],
    [0.195, 0.359], [0.179, 0.361], [0.174, 0.30],
  ], 'iron', 56, 0.026)
  // Rolled lip, cast band and low domed pegs. The belly gets the light.
  s.lathe([[0.192, 0.309], [0.198, 0.316], [0.202, 0.34], [0.205, 0.35]], 'iron')
  s.hoop([0, 0.316, 0], 0.196, 0.0045, 'cast')
  s.hoop([0, 0.345, 0], 0.202, 0.0065, 'cast')
  s.hoop([0, 0.358, 0], 0.198, 0.017, 'cast')
  s.hoop([0, 0.368, 0], 0.202, 0.005, 'worn')
  s.hoop([0, 0.06, 0], 0.145, 0.006, 'cast')
  for (let i = 0; i < 15; ++i) {
    const a = (i + 0.25) * Math.PI * 2 / 15
    s.bead([0.20 * Math.sin(a), 0.332, 0.20 * Math.cos(a)], [0.0064, 0.0064, 0.0064], 'worn', 0, 8)
  }
  for (const sign of [-1, 1]) {
    const h = sign === 1 ? 0.009 : -0.003
    s.curl([[0.179 * sign, 0.311, 0], [0.232 * sign, 0.348 + h, 0.005],
      [0.272 * sign, 0.346 + h, 0.011], [0.289 * sign, 0.307, 0.018],
      [0.26 * sign, 0.257, 0.03], [0.221 * sign, 0.222, 0.047]], 0.0215, 'cast', 20, 12)
    s.bead([0.23 * sign, 0.239, 0.046], [0.023, 0.036, 0.026], 'cast', -0.35 * sign)
    s.bead([0.234 * sign, 0.245, 0.068], [0.011, 0.011, 0.008], 'worn', 0, 9)
  }
  return s.mesh(material)
}

export function feetModel(material: ShaderMaterial) {
  const s = new Sculpture()
  for (const sign of [-1, 1]) for (const depth of [-1, 1]) {
    const fx = 0.151 * sign, fz = depth * 0.096
    s.curl([[fx * 0.82, 0.104, fz], [fx * 0.944, 0.064, fz], [fx * 1.05, 0.032, fz * 1.12],
      [fx * 1.20, 0.017, fz * 1.18]], 0.019, 'cast', 10)
    s.bead([fx, 0.049, fz], [0.024, 0.048, 0.024], 'cast', sign * 0.54)
    s.bead([fx * 1.18, 0.014, fz * 1.16], [0.029, 0.014, 0.025], 'cast', 0, 10)
  }
  return s.mesh(material)
}

export function dripModel(material: ShaderMaterial) {
  const s = new Sculpture()
  for (const [a, length, radius] of [
    [0.78, 0.102, 0.0096], [0.89, 0.057, 0.0057], [-1.23, 0.06, 0.0069], [0.63, 0.039, 0.008],
  ]) {
    const point = (r: number, y: number, th = a): [number, number, number] => [r * Math.sin(th), y, r * Math.cos(th)]
    const foot = point(0.218 + length * 0.17, 0.365 - length, a + 0.043)
    s.curl([point(0.158, 0.352), point(0.193, 0.373), point(0.212, 0.364), point(0.219, 0.341), foot], radius, 'mint', 14)
    s.bead(foot, [radius * 1.45, radius * 2.2, radius * 1.36], 'mint', 0.1)
  }
  return s.mesh(material)
}

// Along local +Y. Scale along one dimension only so a pencil stays slender.
export function wandModel(material: ShaderMaterial) {
  const s = new Sculpture()
  const profile = [
    [0.001, -0.066], [0.016, -0.063], [0.021, -0.049], [0.015, -0.028], [0.014, 0.012],
    [0.018, 0.054], [0.021, 0.069], [0.011, 0.087], [0.013, 0.099], [0.008, 0.134],
    [0.01, 0.15], [0.0082, 0.184], [0.0068, 0.208], [0.0077, 0.232], [0.0043, 0.279],
    [0.004, 0.304], [0.0007, 0.31],
  ]
  const spine = (y: number): [number, number, number] => {
    const t = Math.max(0, y / 0.31)
    return [0.006 * Math.sin(t * Math.PI * 3) * Math.sin(t * Math.PI), y,
      0.004 * Math.sin(t * Math.PI * 2)]
  }
  const body = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 15)
  const pos = body.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = spine(pos.getY(i))
    const grain = 1 + 0.071 * Math.sin(i * 19.87)
    pos.setXYZ(i, x + pos.getX(i) * grain, y, z + pos.getZ(i) * grain)
  }
  body.computeVertexNormals()
  s.add(body, 'wood')
  for (const [y, r, w] of [[-0.059, 0.017, 0.003], [-0.036, 0.018, 0.002],
    [0.04, 0.0175, 0.0027], [0.063, 0.0195, 0.003], [0.072, 0.02, 0.0026],
    [0.09, 0.0131, 0.0032], [0.146, 0.0098, 0.0014], [0.288, 0.0045, 0.0018]]) {
    s.hoop(spine(y), r, w, 'gold', true, 16)
  }
  for (let j = 0; j < 3; j++) {
    const path: [number, number, number][] = []
    for (let i = 0; i < 14; i++) {
      const u = i / 13, a = u * 6.28 + j * 2.094
      const [x, y, z] = spine(0.081 + u * 0.088)
      const r = 0.014 - 0.006 * u
      path.push([x + r * Math.sin(a), y, z + r * Math.cos(a)])
    }
    s.curl(path, 0.0018, 'bronze', 18, 6)
    const a = j * Math.PI * 2 / 3
    s.bead([Math.sin(a) * 0.018, 0.056, Math.cos(a) * 0.018], [0.0045, 0.009, 0.0045], 'mint')
  }
  s.bead([0, 0.306, 0], [0.0046, 0.007, 0.0046], 'ivory')
  const root = new Group()
  root.add(s.mesh(material))
  return root
}
