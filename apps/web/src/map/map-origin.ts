import type { GeoPoint } from '@nearby-departures/core'
import { type ObservedFix, PositionContinuity } from '../position/position-source.ts'

export enum MapOriginKind {
  Place = 'Place',
  Rider = 'Rider',
  Nowhere = 'Nowhere',
  Looking = 'Looking',
}

export interface RiderOrigin {
  kind: MapOriginKind.Rider
  fix: ObservedFix
  lastKnown?: true
}

export type MapOrigin =
  | { kind: MapOriginKind.Place; point: GeoPoint }
  | RiderOrigin
  | { kind: MapOriginKind.Nowhere }
  | { kind: MapOriginKind.Looking }

export function mapOriginOf({
  place,
  fix,
  continuity,
  locating,
}: {
  place: GeoPoint | undefined
  fix: ObservedFix | undefined
  continuity?: PositionContinuity | undefined
  locating: boolean
}): MapOrigin {
  if (place !== undefined) {
    return { kind: MapOriginKind.Place, point: place }
  }

  if (fix !== undefined) {
    return {
      kind: MapOriginKind.Rider,
      fix,
      ...(continuity === PositionContinuity.LastKnown ? { lastKnown: true } : {}),
    }
  }

  return locating ? { kind: MapOriginKind.Looking } : { kind: MapOriginKind.Nowhere }
}
