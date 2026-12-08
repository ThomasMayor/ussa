import { distanceMeters, type GeoPoint } from '@nearby-departures/core'
import { isPoorAccuracy, type ObservedFix } from '../position/position-source.ts'

export interface GlideInputs {
  drawn: GeoPoint
  previous: ObservedFix
  next: ObservedFix
  reducedMotion: boolean
}

export interface Glide {
  from: GeoPoint
  to: GeoPoint
  durationMilliseconds: number
}

export const glideCapMilliseconds = 1000

const glideMinimumMilliseconds = 150
const previousMaximumAgeMilliseconds = 5000
const glideMaximumMeters = 100

function isPlacedDirectly({ drawn, previous, next, reducedMotion }: GlideInputs): boolean {
  const meters = distanceMeters(drawn, next)

  return (
    reducedMotion ||
    meters === 0 ||
    meters > glideMaximumMeters ||
    next.observedAt - previous.observedAt > previousMaximumAgeMilliseconds ||
    (isPoorAccuracy(previous) && !isPoorAccuracy(next))
  )
}

export function glideOf(inputs: GlideInputs): Glide | undefined {
  if (isPlacedDirectly(inputs)) {
    return undefined
  }

  const { drawn, previous, next } = inputs
  const interval = next.observedAt - previous.observedAt

  return {
    from: drawn,
    to: { latitude: next.latitude, longitude: next.longitude },
    durationMilliseconds: Math.min(glideCapMilliseconds, Math.max(glideMinimumMilliseconds, interval)),
  }
}

export function pointOfGlide({ from, to, durationMilliseconds }: Glide, elapsedMilliseconds: number): GeoPoint {
  if (elapsedMilliseconds >= durationMilliseconds) {
    return to
  }

  const share = Math.max(0, elapsedMilliseconds / durationMilliseconds)

  return {
    latitude: from.latitude + share * (to.latitude - from.latitude),
    longitude: from.longitude + share * (to.longitude - from.longitude),
  }
}
