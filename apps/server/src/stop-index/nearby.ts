import {
  distanceMeters,
  earthRadiusMeters,
  isServedOnlyByHiddenModes,
  type KnownTransportMode,
  type NearbyStop,
  type SearchRadius,
  type Stop,
  walkingDistanceMeters,
} from '@nearby-departures/core'

export interface NearbyQuery {
  latitude: number
  longitude: number
  radiusMeters: SearchRadius
  maxStops: number
  hiddenModes: readonly KnownTransportMode[]
}

interface NearbyCandidate {
  stop: Stop
  distance: number
}

const metresPerDegreeOfLatitude = (Math.PI * earthRadiusMeters) / 180

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

export function findNearbyStops(stops: readonly Stop[], query: NearbyQuery): NearbyStop[] {
  const radiusMeters: number = query.radiusMeters
  const latitudeMargin = radiusMeters / metresPerDegreeOfLatitude
  const longitudeMargin = latitudeMargin / Math.cos(radians(query.latitude))
  const candidates: NearbyCandidate[] = []
  for (const stop of stops) {
    if (Math.abs(stop.latitude - query.latitude) > latitudeMargin) {
      continue
    }

    if (Math.abs(stop.longitude - query.longitude) > longitudeMargin) {
      continue
    }

    if (isServedOnlyByHiddenModes(stop, query.hiddenModes)) {
      continue
    }

    const distance = distanceMeters(query, stop)
    if (distance <= radiusMeters) {
      candidates.push({ stop, distance })
    }
  }

  return candidates
    .sort((first, second) => first.distance - second.distance || first.stop.id.localeCompare(second.stop.id))
    .slice(0, query.maxStops)
    .map(({ stop, distance }) => ({
      ...stop,
      distanceMeters: Math.round(distance),
      walkingDistanceMeters: walkingDistanceMeters(distance),
    }))
}
