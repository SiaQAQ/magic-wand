import { clamp } from '../core/types'

export function windFilter(ctx: BaseAudioContext) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = windResponse(0).cutoff
  filter.Q.value = 0.76
  return filter
}

// Octave-rate random bands, each with equal energy. The DC blocker removes
// subsonic drift. The short overlapped tail makes the buffer loop quietly.
export function silkNoise(rate: number, random = Math.random) {
  const size = rate * 2
  const seam = Math.round(rate * 0.045)
  const data = new Float32Array(size + seam)
  const octaves = new Float32Array(10)
  let lo = 0
  const pole = 1 - Math.exp(-2 * Math.PI * 52 / rate)
  for (let i = 0; i < data.length; ++i) {
    let v = 0
    for (let j = 0; j < octaves.length; ++j) {
      if ((i & ((1 << j) - 1)) === 0) octaves[j] = 2 * random() - 1
      v += octaves[j]
    }
    lo += (v - lo) * pole
    data[i] = (v - lo) * 0.14
  }
  for (let i = 0; i < seam; ++i) {
    const k = 0.5 - 0.5 * Math.cos(Math.PI * i / seam)
    data[i] = data[i + size] * (1 - k) + data[i] * k
  }
  return data.subarray(0, size)
}

export function windResponse(speed: number) {
  const power = clamp((speed - 0.068) * 0.85)
  return { power, cutoff: 295 + 745 * Math.sqrt(power), gain: 0.114 * power }
}
