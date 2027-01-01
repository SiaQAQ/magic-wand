import { tuning } from '../config'
import type { Result } from '../core/engine'
import type { Side } from '../core/types'

type Motor = {
  pulse?: (intensity: number, ms: number) => Promise<boolean>
  playEffect?: (type: 'dual-rumble', params: GamepadEffectParameters) => Promise<unknown>
}
export function vibrate(pad: Gamepad | undefined, strength: number, ms: number) {
  if (!pad) return false
  const motor: Motor | undefined = (pad as Gamepad & { hapticActuators?: Motor[] }).hapticActuators?.[0]
    ?? pad.vibrationActuator
  try {
    if (!motor?.pulse && !motor?.playEffect) return false
    const result = motor.pulse ? motor.pulse(strength, ms) :
      motor.playEffect!('dual-rumble', { duration: ms, startDelay: 0, strongMagnitude: strength, weakMagnitude: strength })
    Promise.resolve(result).catch(() => undefined)
    return true
  } catch { return false }
}

export class Haptics {
  private nextBubble = 0
  private bubbleUntil = 0
  private source?: number
  private pulseCount = 0
  count = 0

  step(out: Result, pads: Partial<Record<Side, Gamepad>>) {
    const { frame, actions, pot, wand } = out
    const config = tuning.haptics
    const send = (side: Side, { strength, ms }: { strength: number, ms: number }, weight = 1) => {
      if (vibrate(pads[side], strength * weight, ms)) this.count++
    }
    if (this.source !== frame.right?.id || !wand?.hand.reliable || pot.frozen) {
      this.source = frame.right?.id
      this.bubbleUntil = 0
    }
    for (const a of actions) {
      if (a === 'replay') this.bubbleUntil = 0
      if (a === 'hold') send('left', config.hold)
      if (a === 'swirl') {
        this.bubbleUntil = frame.t + 0.76
        this.nextBubble = frame.t
      }
      if (a === 'flick' || a === 'lift' || a === 'slash') {
        send('right', config[a])
        this.nextBubble = frame.t + 0.12
      }
    }
    if (!pot.frozen && frame.t < this.bubbleUntil && frame.t >= this.nextBubble) {
      send('right', config.swirl, ++this.pulseCount % 3 ? 0.76 : 1.25)
      this.nextBubble = frame.t + config.swirlInterval
    }
  }
}
