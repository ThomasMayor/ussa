import {
  boxAround,
  boxInCoveredArea,
  defaultPlaceNameOf,
  defaultPlaceNameRadiusMeters,
  type GeoPoint,
  type Stop,
} from '@nearby-departures/core'
import { ApiOutcome, type ApiClient } from '../api/api-client.ts'
import { stopDisplayName } from '../board/stop-name.ts'
import { t } from '../i18n/t.ts'

export interface PlaceNames {
  whileUnsaved: string
  onceSaved: string
}

export type PlaceNamesApi = Pick<ApiClient, 'mapStops'>

function nearStop(stopName: string): string {
  return t('place.defaultName', { stop: stopDisplayName(stopName) })
}

export function placeNamesOf(point: GeoPoint, stops: readonly Stop[]): PlaceNames {
  return {
    whileUnsaved: defaultPlaceNameOf(point, stops, { generic: t('place.chosenName'), nearStop }),
    onceSaved: defaultPlaceNameOf(point, stops, { generic: t('place.genericName'), nearStop }),
  }
}

export async function askPlaceNames(
  api: PlaceNamesApi,
  point: GeoPoint,
  signal?: AbortSignal,
): Promise<PlaceNames | undefined> {
  const result = await api
    .mapStops(boxInCoveredArea(boxAround(point, defaultPlaceNameRadiusMeters)), signal)
    .catch(() => undefined)

  return result?.outcome === ApiOutcome.Ok ? placeNamesOf(point, result.value.stops) : undefined
}
