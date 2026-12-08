import type { MapBox, MapStopsResponse } from '@nearby-departures/core'
import { act } from '@testing-library/preact'
import { vi } from 'vitest'
import { ApiOutcome, type ApiResult } from '../../src/api/api-client.ts'
import type { PlacePage } from '../../src/place/place-in-use.ts'

export const nearBelAirNames = { whileUnsaved: "Près de l'arrêt Bel-Air", onceSaved: "Près de l'arrêt Bel-Air" }

export function fakePage(): PlacePage & { show: (visible: boolean) => void; listeners: () => number } {
  const events = new EventTarget()
  let visibilityState: DocumentVisibilityState = 'visible'
  let listening = 0

  return {
    get visibilityState() {
      return visibilityState
    },
    listeners: () => listening,
    addEventListener: (type, listener) => {
      listening += 1
      events.addEventListener(type, listener)
    },
    removeEventListener: (type, listener) => {
      listening -= 1
      events.removeEventListener(type, listener)
    },
    show: (visible) => {
      visibilityState = visible ? 'visible' : 'hidden'
      events.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

export type MapStopsAsker = (box: MapBox, signal?: AbortSignal) => Promise<ApiResult<MapStopsResponse>>

export function answeringWith(result: ApiResult<MapStopsResponse>) {
  return vi.fn<MapStopsAsker>(() => Promise.resolve(result))
}

export function answering(stops: MapStopsResponse['stops']) {
  return answeringWith({ outcome: ApiOutcome.Ok, value: { stops } })
}

export function settled(): Promise<void> {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}
