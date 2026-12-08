import type { GeolocationLike, PositionFix } from '../../src/position/position-source.ts'

export interface FakeGeolocation extends GeolocationLike {
  cachedFix(fix: PositionFix, observedAt?: number): void
  watchFix(fix: PositionFix, observedAt?: number): void
  cachedError(code: number): void
  watchError(code: number): void
  currentOptions?: PositionOptions
  watchOptions?: PositionOptions
  cleared: number[]
}

export function geolocationPosition(fix: PositionFix, observedAt = Date.now()): GeolocationPosition {
  const coords = {
    latitude: fix.latitude,
    longitude: fix.longitude,
    accuracy: fix.accuracyMeters,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON: () => ({}),
  }
  return { coords, timestamp: observedAt, toJSON: () => ({}) }
}

export function positionError(code: number): GeolocationPositionError {
  return { code, message: 'failed', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }
}

export function fakeGeolocation(): FakeGeolocation {
  let onCached: PositionCallback = () => undefined
  let onCachedError: PositionErrorCallback = () => undefined
  let onWatch: PositionCallback = () => undefined
  let onWatchError: PositionErrorCallback = () => undefined
  let nextWatchId = 7
  const fake: FakeGeolocation = {
    cleared: [],
    getCurrentPosition(success, error, options) {
      onCached = success
      if (error) {
        onCachedError = error
      }

      if (options) {
        fake.currentOptions = options
      }
    },
    watchPosition(success, error, options) {
      onWatch = success
      if (error) {
        onWatchError = error
      }

      if (options) {
        fake.watchOptions = options
      }

      nextWatchId += 1
      return nextWatchId - 1
    },
    clearWatch(id) {
      fake.cleared.push(id)
    },
    cachedFix: (fix, observedAt) => {
      onCached(geolocationPosition(fix, observedAt))
    },
    watchFix: (fix, observedAt) => {
      onWatch(geolocationPosition(fix, observedAt))
    },
    cachedError: (code) => {
      onCachedError(positionError(code))
    },
    watchError: (code) => {
      onWatchError(positionError(code))
    },
  }
  return fake
}
