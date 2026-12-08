import type { MapBox, MapStop } from '@nearby-departures/core'

export enum MapStopsKind {
  Idle = 'Idle',
  Loading = 'Loading',
  Loaded = 'Loaded',
  Failed = 'Failed',
}

export interface MapStopsState {
  kind: MapStopsKind
  stops: readonly MapStop[]
}

export interface MapStopsQueryOptions {
  cache: Map<string, readonly MapStop[]>
  fetchStops: (box: MapBox, signal: AbortSignal) => Promise<MapStop[] | undefined>
  onState: (state: MapStopsState) => void
}

export interface MapStopsQuery {
  viewSettled: (box: MapBox | undefined) => void
  viewMoved: (byHand: boolean) => void
  retry: () => void
  stop: () => void
}

export const mapStopsSettleMilliseconds = 300

const noArea = 'none'

function areaOf(box: MapBox | undefined): string {
  return box === undefined ? noArea : [box.south, box.west, box.north, box.east].join(',')
}

export function createMapStopsQuery({ cache, fetchStops, onState }: MapStopsQueryOptions): MapStopsQuery {
  let settling: { area: string; timer: ReturnType<typeof setTimeout> } | undefined
  let asking: AbortController | undefined
  let drawn: readonly MapStop[] = []
  let settledArea: string | undefined
  let failedBox: MapBox | undefined

  function say(kind: MapStopsKind, stops: readonly MapStop[]): void {
    drawn = stops
    onState({ kind, stops })
  }

  function stopWaiting(): void {
    clearTimeout(settling?.timer)
    settling = undefined
  }

  function stopAsking(): void {
    asking?.abort()
    asking = undefined
  }

  function ask(box: MapBox): void {
    const area = areaOf(box)
    const request = new AbortController()
    asking = request
    settledArea = area
    failedBox = undefined
    say(MapStopsKind.Loading, drawn)
    void fetchStops(box, request.signal).then((stops) => {
      if (request.signal.aborted) {
        return
      }

      asking = undefined

      if (stops === undefined) {
        failedBox = box
        say(MapStopsKind.Failed, drawn)
        return
      }

      cache.set(area, stops)
      say(MapStopsKind.Loaded, stops)
    })
  }

  function show(box: MapBox | undefined): void {
    settling = undefined
    settledArea = areaOf(box)
    failedBox = undefined

    if (box === undefined) {
      say(MapStopsKind.Idle, [])
      return
    }

    const kept = cache.get(settledArea)

    if (kept === undefined) {
      ask(box)
    } else {
      say(MapStopsKind.Loaded, kept)
    }
  }

  return {
    viewSettled(box) {
      const area = areaOf(box)

      if (settling?.area === area) {
        return
      }

      stopWaiting()

      if (settledArea === area) {
        return
      }

      stopAsking()
      settledArea = undefined
      failedBox = undefined
      const timer = setTimeout(() => {
        show(box)
      }, mapStopsSettleMilliseconds)
      settling = { area, timer }
    },
    viewMoved(byHand) {
      if (!byHand) {
        return
      }

      stopWaiting()

      if (failedBox !== undefined) {
        settledArea = undefined
      }
    },
    retry() {
      if (failedBox !== undefined && asking === undefined) {
        ask(failedBox)
      }
    },
    stop() {
      stopWaiting()
      stopAsking()
    },
  }
}
