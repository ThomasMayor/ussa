import { boardRefreshIntervalMilliseconds, distanceMeters, never } from '@nearby-departures/core'

export interface PositionFix {
  latitude: number
  longitude: number
  accuracyMeters: number
}

export interface ObservedFix extends PositionFix {
  observedAt: number
}

export enum PositionProblem {
  Denied = 'Denied',
  NoFix = 'NoFix',
}

export enum PositionContinuity {
  Current = 'Current',
  LastKnown = 'LastKnown',
}

export interface GeolocationLike {
  getCurrentPosition(success: PositionCallback, error?: PositionErrorCallback | null, options?: PositionOptions): void
  watchPosition(success: PositionCallback, error?: PositionErrorCallback | null, options?: PositionOptions): number
  clearWatch(watchId: number): void
}

export interface PositionSourceOptions {
  geolocation: GeolocationLike
  onQueryPosition: (fix: PositionFix) => void
  onFix?: (fix: ObservedFix) => void
  onProblem: (problem: PositionProblem) => void
  onContinuity?: (continuity: PositionContinuity) => void
  onAwaitsNewPosition?: (awaits: boolean) => void
}

export interface PositionSource {
  start(): void
  stop(): void
  pause(): void
  resume(): void
  returned(): Promise<void> | undefined
  boardShownAgain(): void
}

enum SourceState {
  NotStarted = 'NotStarted',
  Running = 'Running',
  Paused = 'Paused',
  Ended = 'Ended',
}

export const poorAccuracyMeters = 100
const movementThresholdMeters = 50
const cachedFixMaximumAgeMilliseconds = 10 * 60_000
const firstFixTimeoutMilliseconds = 15_000
const permissionDeniedCode = 1
const returnWaitMilliseconds = 2000
const lastKnownAfterMilliseconds = 30_000

export function isPoorAccuracy(fix: PositionFix): boolean {
  return fix.accuracyMeters > poorAccuracyMeters
}

function fixOf(position: GeolocationPosition): PositionFix {
  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracyMeters: position.coords.accuracy,
  }
}

export function createPositionSource({
  geolocation,
  onQueryPosition,
  onFix,
  onProblem,
  onContinuity,
  onAwaitsNewPosition,
}: PositionSourceOptions): PositionSource {
  let state = SourceState.NotStarted
  let watchId: number | undefined
  let watchNumber = 0
  let latest: PositionFix | undefined
  let latestObservedAt = Number.NEGATIVE_INFINITY
  let queried: PositionFix | undefined
  let queriedAt = 0
  let refinementPending = true
  let awaitsNewPosition = false
  let resumedAt = Number.NEGATIVE_INFINITY
  let continuity: PositionContinuity | undefined
  let queryDueAt: number | undefined
  let pendingQuery: ReturnType<typeof setTimeout> | undefined
  let silence: ReturnType<typeof setTimeout> | undefined
  let returnDeadline: ReturnType<typeof setTimeout> | undefined
  let waitingForTheReturn: (() => void)[] | undefined

  function become(next: PositionContinuity): void {
    if (latest !== undefined && continuity !== next) {
      continuity = next
      onContinuity?.(next)
    }
  }

  function awaitNewPosition(awaits: boolean): void {
    if (awaitsNewPosition !== awaits) {
      awaitsNewPosition = awaits
      onAwaitsNewPosition?.(awaits)
    }
  }

  function endReturnWait(): void {
    clearTimeout(returnDeadline)
    const waiting = waitingForTheReturn ?? []
    waitingForTheReturn = undefined
    for (const goOn of waiting) {
      goOn()
    }
  }

  function forgetDueQuery(): void {
    clearTimeout(pendingQuery)
    queryDueAt = undefined
  }

  function query(fix: PositionFix): void {
    forgetDueQuery()
    queried = fix
    queriedAt = Date.now()
    onQueryPosition(fix)
  }

  function hasMoved(fix: PositionFix): boolean {
    return queried === undefined || distanceMeters(queried, fix) > movementThresholdMeters
  }

  function improvesPoorAccuracy(fix: PositionFix): boolean {
    return queried !== undefined && isPoorAccuracy(queried) && !isPoorAccuracy(fix)
  }

  function queryLatestIfMoved(): void {
    if (latest !== undefined && hasMoved(latest)) {
      query(latest)
    }
  }

  function queryAsDue(): void {
    queryDueAt = undefined
    queryLatestIfMoved()
  }

  function queryWhenDue(dueAt: number): void {
    queryDueAt = dueAt
    pendingQuery = setTimeout(queryAsDue, dueAt - Date.now())
  }

  function goOnWithTheLastKnownPosition(): void {
    queryLatestIfMoved()
    endReturnWait()
  }

  function queryIfNeeded(fix: PositionFix, asksAtOnce: boolean): void {
    if (queried === undefined) {
      query(fix)
      return
    }

    if (!hasMoved(fix)) {
      return
    }

    const dueAt = queriedAt + boardRefreshIntervalMilliseconds
    if (asksAtOnce || improvesPoorAccuracy(fix) || Date.now() >= dueAt) {
      query(fix)
    } else if (queryDueAt === undefined) {
      queryWhenDue(dueAt)
    }
  }

  function isKeptForTooLong(position: GeolocationPosition): boolean {
    return Date.now() - position.timestamp >= lastKnownAfterMilliseconds
  }

  function received(position: GeolocationPosition, isRefinement: boolean, isCurrentPosition: boolean): void {
    const isOlder = position.timestamp < latestObservedAt
    if (isOlder || (awaitsNewPosition && position.timestamp === latestObservedAt)) {
      return
    }

    const isFromBeforeTheReturn = waitingForTheReturn !== undefined && position.timestamp < resumedAt
    const fix = fixOf(position)
    latest = fix
    latestObservedAt = position.timestamp
    onFix?.({ ...fix, observedAt: position.timestamp })
    queryIfNeeded(fix, isRefinement || awaitsNewPosition)
    if (awaitsNewPosition && isFromBeforeTheReturn) {
      return
    }

    awaitNewPosition(false)
    become(isCurrentPosition ? PositionContinuity.Current : PositionContinuity.LastKnown)
    clearTimeout(silence)
    silence = setTimeout(become, lastKnownAfterMilliseconds, PositionContinuity.LastKnown)
    endReturnWait()
  }

  function failed(error: GeolocationPositionError): void {
    if (error.code === permissionDeniedCode) {
      stop()
      onProblem(PositionProblem.Denied)
    } else if (latest === undefined) {
      onProblem(PositionProblem.NoFix)
    }
  }

  function look(): void {
    watchNumber += 1
    const ownNumber = watchNumber
    const isCurrent = () => state === SourceState.Running && watchNumber === ownNumber
    const onFailure = (error: GeolocationPositionError) => {
      if (isCurrent()) {
        failed(error)
      }
    }

    const onWatchFailure = (error: GeolocationPositionError) => {
      if (isCurrent()) {
        become(PositionContinuity.LastKnown)
        failed(error)
      }
    }

    state = SourceState.Running
    geolocation.getCurrentPosition(
      (position) => {
        if (isCurrent()) {
          received(position, false, !isKeptForTooLong(position))
        }
      },
      onFailure,
      {
        maximumAge: cachedFixMaximumAgeMilliseconds,
        enableHighAccuracy: false,
        timeout: firstFixTimeoutMilliseconds,
      },
    )
    watchId = geolocation.watchPosition(
      (position) => {
        if (isCurrent()) {
          const isRefinement = refinementPending
          refinementPending = false
          received(position, isRefinement, true)
        }
      },
      onWatchFailure,
      { enableHighAccuracy: true, maximumAge: 0 },
    )
  }

  function stopLooking(): void {
    clearTimeout(pendingQuery)
    clearTimeout(silence)
    clearTimeout(returnDeadline)
    if (watchId !== undefined) {
      geolocation.clearWatch(watchId)
    }

    watchId = undefined
  }

  function stop(): void {
    state = SourceState.Ended
    stopLooking()
    endReturnWait()
  }

  function start(): void {
    stop()
    latest = undefined
    latestObservedAt = Number.NEGATIVE_INFINITY
    queried = undefined
    queryDueAt = undefined
    refinementPending = true
    awaitNewPosition(false)
    continuity = undefined
    look()
  }

  function lookAgain(): void {
    refinementPending = !awaitsNewPosition
    resumedAt = Date.now()
    become(PositionContinuity.LastKnown)
    returnDeadline = setTimeout(goOnWithTheLastKnownPosition, returnWaitMilliseconds)
    if (queryDueAt !== undefined) {
      queryWhenDue(queryDueAt)
    }

    look()
  }

  return {
    start,
    stop,
    pause() {
      if (state !== SourceState.Running) {
        return
      }

      state = SourceState.Paused
      stopLooking()
      awaitNewPosition(latest !== undefined)
      waitingForTheReturn ??= []
    },
    resume() {
      switch (state) {
        case SourceState.NotStarted:
          start()
          return
        case SourceState.Paused:
          lookAgain()
          return
        case SourceState.Running:
        case SourceState.Ended:
          return
        default:
          never(state)
      }
    },
    boardShownAgain() {
      if (state === SourceState.Running && waitingForTheReturn === undefined) {
        queryLatestIfMoved()
      }
    },
    returned() {
      const waiting = waitingForTheReturn

      return waiting === undefined
        ? undefined
        : new Promise((resolve) => {
            waiting.push(resolve)
          })
    },
  }
}
