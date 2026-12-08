import {
  type FavouriteEntry,
  type GeoPoint,
  isInsideCoveredArea,
  isUnsavedPlaceExpired,
  never,
  placeCoordinateOf,
  savedPlaceIn,
} from '@nearby-departures/core'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n/t.ts'
import { askPlaceNames, type PlaceNames, type PlaceNamesApi } from './place-names.ts'

export enum PlaceInUseKind {
  Unsaved = 'Unsaved',
  Saved = 'Saved',
}

export interface UnsavedPlace {
  kind: PlaceInUseKind.Unsaved
  latitude: number
  longitude: number
  names?: PlaceNames
  hiddenSince?: number
}

export interface SavedPlaceInUse {
  kind: PlaceInUseKind.Saved
  placeId: string
}

export type PlaceInUse = UnsavedPlace | SavedPlaceInUse

export function placeKeyOf({ latitude, longitude }: GeoPoint): string {
  return `${String(latitude)} ${String(longitude)}`
}

export function chosenPlaceOf(point: GeoPoint): UnsavedPlace | undefined {
  const place = { latitude: placeCoordinateOf(point.latitude), longitude: placeCoordinateOf(point.longitude) }

  return isInsideCoveredArea(place) ? { kind: PlaceInUseKind.Unsaved, ...place } : undefined
}

function isAt(place: PlaceInUse | undefined, point: GeoPoint): boolean {
  return (
    place?.kind === PlaceInUseKind.Unsaved && place.latitude === point.latitude && place.longitude === point.longitude
  )
}

export function withPlaceNames(
  place: PlaceInUse | undefined,
  point: GeoPoint,
  names: PlaceNames,
): PlaceInUse | undefined {
  return place?.kind === PlaceInUseKind.Unsaved && isAt(place, point) ? { ...place, names } : place
}

export function unsavedPlaceAt(place: PlaceInUse | undefined, point: GeoPoint): UnsavedPlace | undefined {
  return place?.kind === PlaceInUseKind.Unsaved && isAt(place, point) ? place : undefined
}

function savedPlaceInUseOf(placeId: string | undefined): SavedPlaceInUse | undefined {
  return placeId === undefined ? undefined : { kind: PlaceInUseKind.Saved, placeId }
}

function isSavedPlaceInUse(place: PlaceInUse | undefined, placeId: string): boolean {
  return place?.kind === PlaceInUseKind.Saved && place.placeId === placeId
}

export function placeHiddenAt(place: PlaceInUse | undefined, now: number): PlaceInUse | undefined {
  return place?.kind === PlaceInUseKind.Unsaved && place.hiddenSince === undefined
    ? { ...place, hiddenSince: now }
    : place
}

export function placeOnReturn(place: PlaceInUse | undefined, now: number): PlaceInUse | undefined {
  if (place?.kind !== PlaceInUseKind.Unsaved) {
    return place
  }

  if (isUnsavedPlaceExpired(place.hiddenSince, now)) {
    return undefined
  }

  if (place.hiddenSince === undefined) {
    return place
  }

  const shown: UnsavedPlace = { kind: place.kind, latitude: place.latitude, longitude: place.longitude }

  return place.names === undefined ? shown : { ...shown, names: place.names }
}

export function pointOfPlace(place: PlaceInUse | undefined, entries: readonly FavouriteEntry[]): GeoPoint | undefined {
  if (place === undefined) {
    return undefined
  }

  switch (place.kind) {
    case PlaceInUseKind.Unsaved:
      return { latitude: place.latitude, longitude: place.longitude }
    case PlaceInUseKind.Saved: {
      const saved = savedPlaceIn(entries, place.placeId)

      return saved === undefined ? undefined : { latitude: saved.latitude, longitude: saved.longitude }
    }
    default:
      return never(place)
  }
}

export function nameOfPlace(place: PlaceInUse | undefined, entries: readonly FavouriteEntry[]): string | undefined {
  if (place === undefined) {
    return undefined
  }

  switch (place.kind) {
    case PlaceInUseKind.Unsaved:
      return place.names?.whileUnsaved ?? t('place.chosenName')
    case PlaceInUseKind.Saved:
      return savedPlaceIn(entries, place.placeId)?.name
    default:
      return never(place)
  }
}

export interface PlacePage {
  readonly visibilityState: DocumentVisibilityState
  addEventListener: (type: 'visibilitychange', listener: () => void) => void
  removeEventListener: (type: 'visibilitychange', listener: () => void) => void
}

export interface PlaceInUseOptions {
  api: PlaceNamesApi | undefined
  entries: readonly FavouriteEntry[]
  shownSavedPlaceId?: string | undefined
  page?: PlacePage
  now?: () => number
}

export interface PlaceInUseState {
  place: PlaceInUse | undefined
  point: GeoPoint | undefined
  name: string | undefined
  savedPlaceId: string | undefined
  drops: number
  isInUse: () => boolean
  unsavedAt: (point: GeoPoint) => UnsavedPlace | undefined
  choose: (point: GeoPoint) => boolean
  takeSaved: (placeId: string) => void
  backToPosition: () => void
}

export function usePlaceInUse({
  api,
  entries,
  shownSavedPlaceId,
  page = document,
  now = Date.now,
}: PlaceInUseOptions): PlaceInUseState {
  const [held, setHeld] = useState<PlaceInUse | undefined>(() => savedPlaceInUseOf(shownSavedPlaceId))
  const [followedPlaceId, setFollowedPlaceId] = useState(shownSavedPlaceId)
  const [drops, setDrops] = useState(0)
  const placeRef = useRef<PlaceInUse | undefined>(held)
  const namingRef = useRef<AbortController | undefined>(undefined)
  const arrivesOnSavedPlace =
    followedPlaceId !== shownSavedPlaceId &&
    shownSavedPlaceId !== undefined &&
    !isSavedPlaceInUse(held, shownSavedPlaceId)
  const place = arrivesOnSavedPlace ? savedPlaceInUseOf(shownSavedPlaceId) : held

  if (followedPlaceId !== shownSavedPlaceId) {
    setFollowedPlaceId(shownSavedPlaceId)
  }

  if (arrivesOnSavedPlace) {
    setHeld(place)
  }

  useLayoutEffect(() => {
    placeRef.current = place
  }, [place])

  const put = useCallback((next: PlaceInUse | undefined) => {
    placeRef.current = next
    setHeld(next)
  }, [])

  const stopNaming = useCallback(() => {
    namingRef.current?.abort()
    namingRef.current = undefined
  }, [])

  const choose = useCallback(
    (point: GeoPoint) => {
      const chosen = chosenPlaceOf(point)
      stopNaming()

      if (chosen === undefined) {
        return false
      }

      const at = { latitude: chosen.latitude, longitude: chosen.longitude }
      put(chosen)

      if (api === undefined) {
        return true
      }

      const naming = new AbortController()
      namingRef.current = naming
      void askPlaceNames(api, at, naming.signal).then((names) => {
        if (names !== undefined) {
          put(withPlaceNames(placeRef.current, at, names))
        }
      })

      return true
    },
    [api, put, stopNaming],
  )

  const isInUse = useCallback(() => placeRef.current !== undefined, [])
  const unsavedAt = useCallback((point: GeoPoint) => unsavedPlaceAt(placeRef.current, point), [])

  const takeSaved = useCallback(
    (placeId: string) => {
      stopNaming()
      put(savedPlaceInUseOf(placeId))
    },
    [put, stopNaming],
  )

  const backToPosition = useCallback(() => {
    stopNaming()
    put(undefined)
  }, [put, stopNaming])

  useEffect(() => {
    function onVisibility(): void {
      const before = placeRef.current

      if (page.visibilityState !== 'visible') {
        put(placeHiddenAt(before, now()))
        return
      }

      const after = placeOnReturn(before, now())

      if (before !== undefined && after === undefined) {
        stopNaming()
        setDrops((count) => count + 1)
      }

      put(after)
    }

    page.addEventListener('visibilitychange', onVisibility)

    return () => {
      page.removeEventListener('visibilitychange', onVisibility)
    }
  }, [page, now, put, stopNaming])

  useEffect(
    () => () => {
      namingRef.current?.abort()
    },
    [],
  )

  const point = pointOfPlace(place, entries)

  return {
    place,
    point,
    name: nameOfPlace(place, entries),
    savedPlaceId: place?.kind === PlaceInUseKind.Saved && point !== undefined ? place.placeId : undefined,
    drops,
    isInUse,
    unsavedAt,
    choose,
    takeSaved,
    backToPosition,
  }
}
