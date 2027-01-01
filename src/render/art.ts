import { NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three'
import { artFiles } from '../config/art'
import { tuning } from '../config'

const texture = () => ({ value: null as Texture | null })
export const surfaceMaps = {
  uCobalt: texture(), uCobaltN: texture(), uStraw: texture(), uStrawN: texture(),
  uCobaltWeight: { value: 0 }, uStrawWeight: { value: 0 },
  uPot: texture(), uPotN: texture(), uWood: texture(), uWoodN: texture(),
  uPotWeight: { value: 0 }, uWoodWeight: { value: 0 }, uNormalScale: { value: 1.15 },
}
export const catMap = texture()
export const brushMaps = { uBrush: texture(), uBrushReady: { value: false } }

const loader = new TextureLoader()
const loaded = new Set<string>()
export const artState = () => Array.from(loaded)

function request(name: keyof typeof artFiles, uniform: { value: Texture | null }) {
  loader.load(import.meta.env.BASE_URL + artFiles[name], tex => {
    tex.colorSpace = name.endsWith('Normal') ? NoColorSpace : SRGBColorSpace
    if (name !== 'atlas' && name !== 'portrait') tex.wrapS = tex.wrapT = RepeatWrapping
    tex.anisotropy = 2
    uniform.value = tex
    loaded.add(name)
  }, undefined, () => {
    if (import.meta.env.DEV) console.warn('Using procedural fallback for ' + name)
  })
}

export function startArt() {
  request('atlas', brushMaps.uBrush)
  request('portrait', catMap)
  request('potBase', surfaceMaps.uPot)
  request('walnutBase', surfaceMaps.uWood)
  request('potNormal', surfaceMaps.uPotN)
  request('walnutNormal', surfaceMaps.uWoodN)
  request('cobaltBase', surfaceMaps.uCobalt)
  request('cobaltNormal', surfaceMaps.uCobaltN)
  request('strawBase', surfaceMaps.uStraw)
  request('strawNormal', surfaceMaps.uStrawN)
}

// The first frame always has paint. Swap pairs only when both maps exist.
// Never await a large texture decode in the XR entry or input paths.
export function updateArt(dt: number) {
  const { enabled, normalScale } = tuning.art
  brushMaps.uBrushReady.value = enabled && !!brushMaps.uBrush.value
  const m = surfaceMaps
  const ramp = (n: number) => Math.min(1, n + dt * 3.5)
  m.uNormalScale.value = normalScale
  m.uCobaltWeight.value = enabled && m.uCobalt.value && m.uCobaltN.value ? ramp(m.uCobaltWeight.value) : 0
  m.uStrawWeight.value = enabled && m.uStraw.value && m.uStrawN.value ? ramp(m.uStrawWeight.value) : 0
  m.uPotWeight.value = enabled && m.uPot.value && m.uPotN.value ? ramp(m.uPotWeight.value) : 0
  m.uWoodWeight.value = enabled && m.uWood.value && m.uWoodN.value ? ramp(m.uWoodWeight.value) : 0
}
