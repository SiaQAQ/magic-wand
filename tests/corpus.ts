import { Vector3 } from 'three'
import { random, simulate } from './motion'
import type { Spell } from '../src/core/types'

export function corpus(n = 100, baseSeed = 510) {
  const cases: {spell:Spell, mode:'hand'|'controller', events: string[], duration: number, wrist: number, rate: number, size: number, seed:number, jitter:number}[] = []
  for (const mode of ['controller','hand'] as const) {
    for (const spell of ['flick','swirl','lift','slash'] as const) {
      for (let i=0; i<n; i++) {
        const seed = baseSeed + i * 713
        const rng = random(seed)
        const rate = [60, 72, 90, 120][i % 4]
        const length = 0.075 + rng() * 0.51
        const yaw = (rng()-0.5)*Math.PI*2
        const jitter = (mode === 'hand' ? 0.0038 : 0.0016) * (0.32 + rng() * 0.68)
        const wrist = rng() * 0.85
        const sign = rng() < 0.5 ? -1 : 1
        const drift = rng() * 0.44 - 0.22
        const tilt = rng() * Math.PI
        const start = rng() * Math.PI * 2
        const aspect = 0.72 + rng() * 0.59
        let duration: number, size: number, path: (u: number) => Vector3
        switch (spell) {
          case 'flick':
            duration = 0.065 + rng() * 0.078
            size = 0.049 + rng() * 0.048
            path = u => new Vector3(drift, -0.75, sign * 0.56).multiplyScalar(size * Math.sin(u * Math.PI/2))
            break
          case 'swirl':
            duration = 0.52 + rng() * 1.01
            size = 0.037 + rng() * 0.132
            path = u => {
              const a = start + sign * 2.1 * Math.PI * u
              const y = Math.sin(a) * size * aspect
              return new Vector3(Math.cos(a) * size, Math.sin(tilt) * y, Math.cos(tilt) * y)
            }
            break
          case 'lift':
            duration = 0.119 + rng() * 0.174
            size = 0.147 + rng() * 0.109
            path = u => new Vector3(drift, 1, sign*0.23).multiplyScalar((0.3 - Math.cos(u*Math.PI)*0.5) * size)
            break
          case 'slash':
            duration = 0.117 + rng() * 0.15
            size = 0.259 + rng() * 0.169
            path = u => new Vector3(sign, drift, 0.16).multiplyScalar(-Math.cos(u*Math.PI)*0.5*size)
        }
        const events = simulate({mode,rate,length,yaw,jitter,wrist,duration,path,seed})
        cases.push({spell,mode,events,duration,wrist,rate,size,seed,jitter})
      }
    }
  }
  return cases
}

if (process.argv[1]?.endsWith('/corpus.ts')) {
  const results = corpus(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 510))
  for (const mode of ['controller','hand']) {
    for (const spell of ['flick','swirl','lift','slash']) {
      const trials = results.filter(x => x.spell === spell && x.mode === mode)
      const table: Record<string,number> = {}
      for (const trial of trials) {
        const key = trial.events.join('+') || 'miss'
        table[key] = (table[key] ?? 0) + 1
      }
      console.log(mode,spell,table)
      if (process.argv.includes('--verbose')) console.log(trials.filter(x=>x.events.join()!==spell).slice(0,4))
    }
  }
}
