import { distanceMeters, type GeoPoint, never } from '@nearby-departures/core'
import type { PositionFix } from '../position/position-source.ts'
import { type MapOrigin, MapOriginKind } from './map-origin.ts'
import { type MapOpening, mapOpeningOf, type PanelSize } from './map-view-model.ts'

export enum FollowState {
  AwaitingFix = 'AwaitingFix',
  Following = 'Following',
  Free = 'Free',
}

export enum FollowEvent {
  Position = 'Position',
  HandMove = 'HandMove',
  Return = 'Return',
  PlaceTaken = 'PlaceTaken',
  PlaceLeft = 'PlaceLeft',
}

export interface FollowedView extends MapOpening {
  follow: FollowState | undefined
}

export function followAtOpening(origin: MapOrigin): FollowState | undefined {
  switch (origin.kind) {
    case MapOriginKind.Place:
      return undefined
    case MapOriginKind.Rider:
      return FollowState.Following
    case MapOriginKind.Nowhere:
    case MapOriginKind.Looking:
      return FollowState.AwaitingFix
    default:
      return never(origin)
  }
}

export function followAfter(follow: FollowState | undefined, event: FollowEvent): FollowState | undefined {
  switch (event) {
    case FollowEvent.Position:
      return follow === FollowState.AwaitingFix ? FollowState.Following : follow
    case FollowEvent.HandMove:
      return follow === undefined ? undefined : FollowState.Free
    case FollowEvent.Return:
      return follow === FollowState.Free ? FollowState.Following : follow
    case FollowEvent.PlaceTaken:
      return undefined
    case FollowEvent.PlaceLeft:
      return FollowState.AwaitingFix
    default:
      return never(event)
  }
}

export function keepsTheZoomOnReturn(follow: FollowState | undefined, zoomShowsStops: boolean): boolean {
  return follow === FollowState.Free && zoomShowsStops
}

export function openingViewOf(
  origin: MapOrigin,
  kept: FollowedView | undefined,
  panel: PanelSize,
): FollowedView | undefined {
  const awaitedPositionCame = kept?.follow === FollowState.AwaitingFix && origin.kind === MapOriginKind.Rider

  if (kept !== undefined && !awaitedPositionCame) {
    return kept
  }

  const opening = mapOpeningOf(origin, panel)

  return opening === undefined ? undefined : { ...opening, follow: followAtOpening(origin) }
}

export interface StillZone {
  centredOn: PositionFix
  visible: PanelSize
  metersPerPixel: number
}

function leavesTheMiddleThird(point: GeoPoint, { centredOn, visible, metersPerPixel }: StillZone): boolean {
  const east = distanceMeters(centredOn, { latitude: centredOn.latitude, longitude: point.longitude })
  const north = distanceMeters(centredOn, { latitude: point.latitude, longitude: centredOn.longitude })

  return east > (visible.width / 6) * metersPerPixel || north > (visible.height / 6) * metersPerPixel
}

export function leavesTheStillZone(fix: PositionFix, zone: StillZone): boolean {
  const { centredOn } = zone
  const accuracyMeters = Math.max(centredOn.accuracyMeters, fix.accuracyMeters)

  return distanceMeters(centredOn, fix) > accuracyMeters || leavesTheMiddleThird(fix, zone)
}
