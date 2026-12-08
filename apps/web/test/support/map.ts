import {
  degreesOf,
  earthRadiusMeters,
  type GeoPoint,
  type MapStop,
  radiansOf,
  TransportMode,
} from '@nearby-departures/core'

export const belAir: GeoPoint = { latitude: 46.2047, longitude: 6.143 }

export function pointAt(base: GeoPoint, eastMeters: number, northMeters: number): GeoPoint {
  return {
    latitude: base.latitude + degreesOf(northMeters / earthRadiusMeters),
    longitude: base.longitude + degreesOf(eastMeters / earthRadiusMeters) / Math.cos(radiansOf(base.latitude)),
  }
}

export interface PlatformPlace {
  designation: string
  east: number
  north: number
}

export function mapStopOf(
  id: string,
  point: GeoPoint,
  platforms: readonly PlatformPlace[] = [],
  modes: readonly TransportMode[] = [TransportMode.Bus],
): MapStop {
  return {
    id,
    name: `Genève, ${id}`,
    latitude: point.latitude,
    longitude: point.longitude,
    modes: [...modes],
    platforms: platforms.map(({ designation, east, north }) => ({ designation, ...pointAt(point, east, north) })),
  }
}
