import { type GeoPoint, type KnownTransportMode, never } from '@nearby-departures/core'

export enum MapMarkerKind {
  Rider = 'Rider',
  Place = 'Place',
  Platform = 'Platform',
  Stop = 'Stop',
  StackedStop = 'StackedStop',
  Candidate = 'Candidate',
}

export const mapMarkerAttribute = 'data-map-marker'
export const mapStopAttribute = 'data-map-stop-id'

export function mapMarkerNameOf(kind: MapMarkerKind): string {
  switch (kind) {
    case MapMarkerKind.Rider:
      return 'rider'
    case MapMarkerKind.Place:
      return 'place'
    case MapMarkerKind.Platform:
      return 'platform'
    case MapMarkerKind.Stop:
      return 'stop'
    case MapMarkerKind.StackedStop:
      return 'stacked-stop'
    case MapMarkerKind.Candidate:
      return 'candidate'
    default:
      return never(kind)
  }
}

export interface PixelOffset {
  x: number
  y: number
}

export interface PlatformMarker {
  kind: MapMarkerKind.Platform
  stopId: string
  designation: string
  point: GeoPoint
  offset: PixelOffset
  widthPixels: number
  onBoard: boolean
}

export interface StopIconMarker {
  kind: MapMarkerKind.Stop | MapMarkerKind.StackedStop
  stopId: string
  mode: KnownTransportMode | undefined
  point: GeoPoint
  onBoard: boolean
}

export type StopMarker = PlatformMarker | StopIconMarker

export type MapMarker =
  | StopMarker
  | { kind: MapMarkerKind.Rider; point: GeoPoint; heading?: number; accuracyMeters?: number; lastKnown?: true }
  | { kind: MapMarkerKind.Place; point: GeoPoint }
  | { kind: MapMarkerKind.Candidate; point: GeoPoint }

const squareEms = 1.375

export function squarePixelsOf(emPixels: number): number {
  return squareEms * emPixels
}
