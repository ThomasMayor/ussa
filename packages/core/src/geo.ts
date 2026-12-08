import { walkingDistanceRoundingMeters } from './api-schema.ts'

export interface GeoPoint {
  latitude: number
  longitude: number
}

export const earthRadiusMeters = 6_371_000

export function radiansOf(degrees: number): number {
  return (degrees * Math.PI) / 180
}

export function degreesOf(radians: number): number {
  return (radians * 180) / Math.PI
}

export function distanceMeters(from: GeoPoint, to: GeoPoint): number {
  const latitudeChange = radiansOf(to.latitude - from.latitude)
  const longitudeChange = radiansOf(to.longitude - from.longitude)
  const halfChord =
    Math.sin(latitudeChange / 2) ** 2 +
    Math.cos(radiansOf(from.latitude)) * Math.cos(radiansOf(to.latitude)) * Math.sin(longitudeChange / 2) ** 2
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(halfChord))
}

export const walkingDetourFactor = 1.3

export function walkingDistanceMeters(straightLineMeters: number): number {
  return (
    Math.round((straightLineMeters * walkingDetourFactor) / walkingDistanceRoundingMeters) *
    walkingDistanceRoundingMeters
  )
}
