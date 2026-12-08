import { distanceMeters, type GeoPoint, isInsideCoveredArea, never } from '@nearby-departures/core'
import { FollowState } from './follow-state.ts'
import { type MapOrigin, MapOriginKind } from './map-origin.ts'

export const candidateMinimumPixels = 48
export const candidateMinimumMeters = 30
export const pillQuietMilliseconds = 300
export const mapQuietAfterPillMilliseconds = 400

export interface CandidateView {
  aim: GeoPoint
  centre: GeoPoint
  origin: MapOrigin
  follow: FollowState | undefined
  metersPerPixel: number
}

function awayFrom(point: GeoPoint, { centre, metersPerPixel }: CandidateView): boolean {
  return distanceMeters(centre, point) >= Math.max(candidateMinimumPixels * metersPerPixel, candidateMinimumMeters)
}

function isOffered(view: CandidateView): boolean {
  const { origin } = view

  switch (origin.kind) {
    case MapOriginKind.Looking:
      return false
    case MapOriginKind.Nowhere:
      return true
    case MapOriginKind.Rider:
      return view.follow === FollowState.Free && awayFrom(origin.fix, view)
    case MapOriginKind.Place:
      return awayFrom(origin.point, view)
    default:
      return never(origin)
  }
}

export function candidateOf(view: CandidateView): GeoPoint | undefined {
  const { latitude, longitude } = view.aim
  const candidate = { latitude, longitude }

  return isInsideCoveredArea(candidate) && isOffered(view) ? candidate : undefined
}
