// Each PCM bank holds equal-length, individually tuned one-shots.
export const banks = {
  cello: { path: 'audio/cello.wav', seconds: 2.42, roots: [36, 40, 43, 47, 50, 53, 57, 60] },
  pizz: { path: 'audio/pizz.wav', seconds: 0.94, roots: [43, 50, 57, 64] },
  viola: { path: 'audio/viola.wav', seconds: 2.34, roots: [55, 59, 62, 65, 69, 72] },
  clarinet: { path: 'audio/clarinet.wav', seconds: 1.48, roots: [62, 65, 70, 74, 77] },
  flute: { path: 'audio/flute.wav', seconds: 1.34, roots: [72, 76, 81] },
  harp: { path: 'audio/harp.wav', seconds: 1.66, roots: [55, 59, 62, 65, 69, 72, 76, 79, 86, 89] },
  celesta: { path: 'audio/celesta.wav', seconds: 1.48, roots: [67, 72, 76, 79, 83, 86, 91] },
} as const
export type Instrument = keyof typeof banks
export const sampleFiles = [...Object.values(banks).map(b => b.path), 'audio/SOURCES.txt']
