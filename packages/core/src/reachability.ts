import { type DepartureTimes, effectiveAtMilliseconds } from './departure.ts'
import { Reach } from './enums.ts'
import { never } from './never.ts'

export const walkingSpeedMetersPerHour = 5000
const millisecondsPerHour = 3_600_000
const millisecondsPerMinute = 60_000

export interface ReachableDeparture extends DepartureTimes {
  cancelled: boolean
}

export function walkingMilliseconds(walkingDistanceMeters: number): number {
  return (walkingDistanceMeters * millisecondsPerHour) / walkingSpeedMetersPerHour
}

export function walkingMinutesShown(walkingDistanceMeters: number): number {
  return Math.max(1, Math.floor(walkingMilliseconds(walkingDistanceMeters) / millisecondsPerMinute))
}

export function judgedWalkingDistanceOf(reach: Reach, walkingDistanceMeters: number | undefined): number | undefined {
  switch (reach) {
    case Reach.FromRider:
      return walkingDistanceMeters
    case Reach.NotJudged:
      return undefined
    default:
      return never(reach)
  }
}

export function isTooLate(
  departure: ReachableDeparture,
  walkingDistanceMeters: number | undefined,
  now: number,
): boolean {
  if (departure.cancelled || walkingDistanceMeters === undefined) {
    return false
  }

  return effectiveAtMilliseconds(departure) - now < walkingMilliseconds(walkingDistanceMeters)
}

export function nextReachabilityChangeAt(
  departures: readonly (ReachableDeparture & { stopId: string })[],
  walkingDistanceOf: (stopId: string) => number | undefined,
  now: number,
): number | undefined {
  const changes = departures.flatMap((departure) => {
    const walkingDistanceMeters = walkingDistanceOf(departure.stopId)
    if (departure.cancelled || walkingDistanceMeters === undefined) {
      return []
    }

    const lastReachableAt = effectiveAtMilliseconds(departure) - walkingMilliseconds(walkingDistanceMeters)
    return lastReachableAt >= now ? [lastReachableAt + 1] : []
  })
  return changes.length === 0 ? undefined : Math.min(...changes)
}
