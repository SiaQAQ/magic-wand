import type { Instrument } from '../config/audio'
import { BEATS } from './performance'

export type Note = { beat: number, instrument: Instrument, key: number, beats: number, level: number }
type Bar = [number, number, number, number, number, ...number[]]

// Original chamber waltz. Three eight-bar phrases, the middle one turns
// through the relative minor. Each row gives the bass, three close-voiced
// tones, a bowed answer and the woodwind line in eighth-note slots.
// Zero is a rest, -1 extends the previous wind note.
export const bars: Bar[] = [
  [38,57,62,66,45,  69,-1,74,73,71,69],
  [42,57,61,64,49,  68,-1,69,-1,64,0],
  [43,59,62,67,50,  67,71,74,-1,76,74],
  [45,57,62,64,52,  73,-1,71,69,64,0],
  [47,59,62,66,54,  66,69,71,-1,74,76],
  [42,57,61,66,49,  78,-1,76,73,69,0],
  [40,55,59,64,47,  67,69,71,74,76,79],
  [45,55,61,64,52,  76,-1,73,71,69,0],

  [47,54,59,62,50,  74,73,71,-1,66,69],
  [45,57,62,66,50,  69,-1,66,62,64,66],
  [43,55,59,62,47,  67,-1,71,74,79,78],
  [40,55,59,64,52,  76,-1,-1,74,71,0],
  [38,57,62,66,54,  69,74,78,-1,76,74],
  [37,57,61,64,45,  73,69,64,-1,69,73],
  [40,55,59,64,47,  71,-1,67,71,76,74],
  [45,57,61,67,49,  73,-1,71,69,67,0],

  [38,57,62,66,50,  66,69,74,76,78,-1],
  [42,57,61,64,52,  76,73,69,-1,64,69],
  [43,59,62,67,50,  71,74,79,78,76,74],
  [47,59,62,66,54,  78,-1,74,71,66,0],
  [40,55,59,64,52,  67,71,76,79,81,79],
  [45,55,61,64,49,  76,73,69,71,73,76],
  [38,57,62,66,45,  78,-1,76,74,69,66],
  [38,57,62,66,38,  74,-1,-1,-1,0,0],
]

function arrange() {
  const bed: Note[] = []
  const dance: Note[] = []
  const play = (layer: Note[], instrument: Instrument, beat: number, key: number, beats: number, level: number) => {
    if (beat >= BEATS) return
    layer.push({ beat, instrument, key, beats: Math.min(beats, BEATS - beat), level })
  }
  bars.forEach(([bass, lo, mid, hi, answer, ...line], bar) => {
    const b = bar * 3, ending = bar === 23
    const lift = bar >= 16 && bar < 23 ? 1.12 : bar >= 8 && bar <= 11 ? 0.9 : 1
    const rhythm = bar % 4
    play(bed, 'cello', b, bass, ending ? 2.92 : rhythm === 0 ? 2.05 : 1.62, 0.40 * lift)
    play(bed, 'viola', b, mid, 2.94, 0.155 * lift)
    play(bed, 'viola', b + 0.03, hi, ending ? 2.91 : 2.63, 0.12 * lift)
    if (!ending) {
      play(bed, 'pizz', b + 1, lo, 0.81, 0.264 * lift)
      play(bed, 'pizz', b + 2, rhythm === 1 ? mid : lo, 0.77, 0.20 * lift)
      play(bed, 'cello', b + (rhythm === 0 ? 1.97 : 1.52), answer, rhythm === 0 ? 0.94 : 1.33, 0.27 * lift)
      if (rhythm === 3 || bar > 15) play(bed, 'pizz', b + 2.5, mid, 0.49, 0.15)
    } else play(bed, 'cello', b, 50, 2.9, 0.18)
    for (let i = 0; i < line.length; ++i) {
      const n = line[i]
      if (n <= 0) continue
      let length = 1
      while (line[i + length] === -1) length++
      const flute = n >= 78 || (bar >= 8 && bar < 16 && n >= 72)
      const level = (i === 0 ? 0.286 : i % 2 ? 0.206 : 0.235) * lift
      play(dance, flute ? 'flute' : 'clarinet', b + i / 2, n, length * 0.5 + 0.045, level)
      if (bar >= 16 && i === 0 && n >= 73) play(dance, 'clarinet', b, n - 12, 0.83, 0.10)
    }
    const peal = rhythm % 2 ? [mid, hi, lo] : [lo, mid, hi]
    // Give every possible entry beat a mallet attack and a woodwind onset.
    for (let i = 0; i < 3; ++i) {
      if (ending && i > 0) break
      const time = b + i
      play(dance, 'celesta', time, (ending ? mid : peal[i]) + 12, ending ? 2.18 : 1.32,
        (i === 0 ? 0.223 : i === 1 ? 0.16 : 0.182) * lift)
      if ((bar > 15 || rhythm === 2) && i === 1) play(dance, 'celesta', time + 0.5, mid + 12, 1, 0.093)
    }
    if (ending) play(dance, 'celesta', b + 0.07, 86, 2.55, 0.109)
  })
  const order = (x: Note, y: Note) => x.beat - y.beat
  return { bed: bed.sort(order), dance: dance.sort(order) }
}
export const score = arrange()

export function arpeggio(beat: number) {
  const [, a, b, c] = bars[Math.max(0, Math.min(23, Math.floor(beat / 3)))]
  // Keep the same harmonic centre for the wand's immediate overtones,
  // vary the harp's reply at the end of each phrase.
  if (beat % 3 !== 0) return [b, c, a + 12, b + 12]
  if (beat === 69) return [b, c, a + 12, b + 12, c + 12, b + 24]
  if (beat % 12 === 3) return [a, c, b + 12, a + 12]
  if (beat % 12 === 6) return [b, c, a + 12, c + 12, b + 12]
  if (beat % 12 === 9) return [a + 12, c, b, a, b]
  return [a, b, c, a + 12, b + 12, c + 12]
}
