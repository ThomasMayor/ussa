import { never } from '@nearby-departures/core'

export enum MapLoadKind {
  Loading = 'Loading',
  Drawn = 'Drawn',
  Incomplete = 'Incomplete',
}

export enum MapLoadEvent {
  Drawn = 'Drawn',
  Incomplete = 'Incomplete',
  Complete = 'Complete',
  ContextLost = 'ContextLost',
  ContextRestored = 'ContextRestored',
}

export interface MapLoadState {
  drawn: boolean
  incomplete: boolean
  contextLost: boolean
}

export const initialMapLoadState: MapLoadState = {
  drawn: false,
  incomplete: false,
  contextLost: false,
}

export function mapLoadStateAfter(state: MapLoadState, event: MapLoadEvent): MapLoadState {
  switch (event) {
    case MapLoadEvent.Drawn:
      return { ...state, drawn: true }
    case MapLoadEvent.Incomplete:
      return { ...state, incomplete: true }
    case MapLoadEvent.Complete:
      return { ...state, incomplete: false }
    case MapLoadEvent.ContextLost:
      return { ...state, contextLost: true }
    case MapLoadEvent.ContextRestored:
      return { ...state, contextLost: false }
    default:
      return never(event)
  }
}

export function mapLoadKindOf(state: MapLoadState): MapLoadKind {
  if (!state.drawn || state.contextLost) {
    return MapLoadKind.Loading
  }

  return state.incomplete ? MapLoadKind.Incomplete : MapLoadKind.Drawn
}

export interface TileId {
  z: number
  x: number
  y: number
}

export interface TileView {
  area: string
  wants: (tile: TileId) => boolean
  tilesPending: () => boolean
}

export interface TileWatchOptions {
  onRetry: (tiles: TileId[]) => void
  onIncomplete: (incomplete: boolean) => void
}

export interface TileWatch {
  tileFailed: (tile: TileId) => void
  tileLoaded: (tile: TileId) => void
  viewSettled: (view: TileView) => void
  retryNow: () => void
  stop: () => void
}

export const firstRetryMilliseconds = 3000
export const secondRetryMilliseconds = 20_000
export const laterRetryMilliseconds = 60_000
export const pendingLimitMilliseconds = 10_000

export function tileKeyOf({ z, x, y }: TileId): string {
  return `${String(z)}/${String(x)}/${String(y)}`
}

export function createTileWatch({ onRetry, onIncomplete }: TileWatchOptions): TileWatch {
  const failed = new Map<string, TileId>()
  let view: TileView = { area: '', wants: () => true, tilesPending: () => false }
  let retries = 0
  let failedAfterRetry = false
  let pendingTooLong = false
  let saidIncomplete = false
  let stopped = false
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let pendingTimer: ReturnType<typeof setTimeout> | undefined

  function missing(): TileId[] {
    return [...failed.values()].filter((tile) => view.wants(tile))
  }

  function say(): void {
    const incomplete = (failedAfterRetry && missing().length > 0) || pendingTooLong

    if (incomplete !== saidIncomplete) {
      saidIncomplete = incomplete
      onIncomplete(incomplete)
    }
  }

  function delayAfter(retry: number): number {
    switch (retry) {
      case 0:
        return firstRetryMilliseconds
      case 1:
        return secondRetryMilliseconds - firstRetryMilliseconds
      default:
        return laterRetryMilliseconds
    }
  }

  function retry(): void {
    retries += 1
    onRetry(missing())
  }

  function schedule(): void {
    retryTimer = setTimeout(() => {
      retry()
      schedule()
    }, delayAfter(retries))
  }

  function followTheIncident(): void {
    if (missing().length > 0) {
      if (retryTimer === undefined) {
        schedule()
      }

      return
    }

    clearTimeout(retryTimer)
    retryTimer = undefined
    retries = 0
    failedAfterRetry = false
  }

  function settle(): void {
    pendingTooLong &&= view.tilesPending()
    followTheIncident()
    say()
  }

  return {
    tileFailed(tile) {
      if (stopped) {
        return
      }

      failed.set(tileKeyOf(tile), tile)
      failedAfterRetry ||= retries > 0 && view.wants(tile)
      settle()
    },
    tileLoaded(tile) {
      if (stopped) {
        return
      }

      failed.delete(tileKeyOf(tile))
      settle()
    },
    viewSettled(settledView) {
      if (stopped) {
        return
      }

      const isAnotherArea = settledView.area !== view.area
      view = settledView

      if (isAnotherArea || pendingTimer === undefined) {
        clearTimeout(pendingTimer)
        pendingTimer = setTimeout(() => {
          pendingTimer = undefined
          pendingTooLong = view.tilesPending()
          say()
        }, pendingLimitMilliseconds)
      }

      settle()
    },
    retryNow() {
      if (!stopped && missing().length > 0) {
        retry()
      }
    },
    stop() {
      stopped = true
      clearTimeout(retryTimer)
      clearTimeout(pendingTimer)
      retryTimer = undefined
      pendingTimer = undefined
      failed.clear()
    },
  }
}
