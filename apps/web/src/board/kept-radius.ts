import type { SearchRadius } from '@nearby-departures/core'

export interface WidenedRadius {
  originKey: string
  radius: SearchRadius
}

export interface KeptRadius {
  widened: () => WidenedRadius | undefined
  keep: (widened: WidenedRadius) => void
}

export function createKeptRadius(): KeptRadius {
  let kept: WidenedRadius | undefined

  return {
    widened: () => kept,
    keep(widened) {
      kept = widened
    },
  }
}
