import { distanceMeters, type MapBox, type MapStop, maximumMapStops } from '@nearby-departures/core'
import type { StopIndex } from './stop-index.ts'

export function findMapStops(index: Pick<StopIndex, 'stops' | 'platformsByStopId'>, box: MapBox): MapStop[] {
  const centre = { latitude: (box.south + box.north) / 2, longitude: (box.west + box.east) / 2 }

  return index.stops
    .filter(
      ({ latitude, longitude }) =>
        latitude >= box.south && latitude <= box.north && longitude >= box.west && longitude <= box.east,
    )
    .map((stop) => ({ stop, distance: distanceMeters(centre, stop) }))
    .sort((first, second) => first.distance - second.distance || first.stop.id.localeCompare(second.stop.id))
    .slice(0, maximumMapStops)
    .map(({ stop: { id, name, latitude, longitude, modes } }) => ({
      id,
      name,
      latitude,
      longitude,
      modes,
      platforms: [...(index.platformsByStopId.get(id) ?? [])],
    }))
}
