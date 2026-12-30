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
  ], 'blue', 56, 0.026)
  s.lathe([[0.188, 0.317], [0.198, 0.324], [0.199, 0.34], [0.205, 0.351]], 'bronze')
  s.hoop([0, 0.318, 0], 0.195, 0.0045, 'gold')
  s.hoop([0, 0.343, 0], 0.203, 0.0065, 'gold')
  s.hoop([0, 0.358, 0], 0.198, 0.018, 'black')
  s.hoop([0, 0.368, 0], 0.206, 0.0068, 'bronze')
  s.hoop([0, 0.372, 0], 0.197, 0.0042, 'gold')
  s.hoop([0, 0.061, 0], 0.147, 0.009, 'bronze')
  s.hoop([0, 0.058, 0], 0.154, 0.0035, 'gold')

  for (let i = 0; i < 18; ++i) {
    const a = (i + 0.25) * Math.PI / 9
    s.bead([0.199 * Math.sin(a), 0.333, 0.199 * Math.cos(a)], [0.0056, 0.0061, 0.0056], 'gold', 0, 7)
  }
  for (const sign of [-1, 1]) {
    const h = sign === 1 ? 0.011 : -0.003
    s.curl([[0.181 * sign, 0.302, 0.012], [0.233 * sign, 0.35 + h, 0.006],
      [0.28 * sign, 0.342 + h, 0.01], [0.293 * sign, 0.296, 0.019],
      [0.253 * sign, 0.234, 0.031], [0.216 * sign, 0.211, 0.05]], 0.019, 'black', 24, 10)
    s.curl([[0.2 * sign, 0.334, 0.021], [0.245 * sign, 0.367 + h, 0.017],
      [0.288 * sign, 0.347 + h, 0.022], [0.31 * sign, 0.308, 0.017],
      [0.28 * sign, 0.244, 0.028]], 0.0048, 'bronze')
    s.bead([0.244 * sign, 0.233, 0.05], [0.023, 0.043, 0.022], 'bronze', -0.35 * sign)
    s.bead([0.247 * sign, 0.241, 0.068], [0.013, 0.015, 0.009], 'gold')
  }

  // Brass inlay following the curvature of the belly.
  s.hoop([0, 0.21, 0.238], 0.050, 0.0034, 'bronze', false, 32)
  s.bead([0, 0.21, 0.236], [0.049, 0.049, 0.011], 'black', 0, 18)
  s.add(star(0.034, 1.57), 'gold', [0, 0.21, 0.246])
  s.add(star(0.026, 1).rotateZ(Math.PI / 4), 'bronze', [0, 0.21, 0.246])
  s.bead([0, 0.21, 0.256], [0.01, 0.012, 0.007], 'mint')
  for (const sign of [-1, 1]) {
    s.curl([[0.018 * sign, 0.257, 0.227], [0.058 * sign, 0.248, 0.223],
      [0.091 * sign, 0.213, 0.222], [0.125 * sign, 0.211, 0.206],
      [0.138 * sign, 0.233, 0.19], [0.125 * sign, 0.248, 0.194],
      [0.113 * sign, 0.238, 0.201]], 0.0032, 'bronze', 20, 6)
    s.add(star(0.009).rotateY(0.7 * sign), 'gold', [0.161 * sign, 0.211, 0.182])
    s.bead([0.061 * sign, 0.21, 0.237], [0.006, 0.006, 0.005], 'gold')
  }
  return s.mesh(material)
}

export function feetModel(material: ShaderMaterial) {
  const s = new Sculpture()
  for (const sign of [-1, 1]) for (const depth of [-1, 1]) {
    const fx = 0.151 * sign, fz = depth * 0.096
    s.curl([[fx * 0.86, 0.085, fz], [fx, 0.045, fz], [fx * 1.079, 0.021, fz * 1.12],
      [fx * 1.22, 0.014, fz * 1.18]], 0.014, 'bronze', 11)
    s.bead([fx, 0.045, fz], [0.022, 0.046, 0.018], 'black', sign * 0.55)
    s.bead([fx * 1.18, 0.012, fz * 1.16], [0.024, 0.012, 0.023], 'bronze')
    s.bead([fx * 1.045, 0.047, fz * 1.16], [0.009, 0.019, 0.008], 'gold', sign * 0.53)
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
