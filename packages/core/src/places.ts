import * as z from 'zod/mini'
import { type GeoPoint, distanceMeters } from './geo.ts'
import { isInsideCoveredArea } from './map-area.ts'

export const maximumPlaceNameLength = 40
export const maximumDefaultPlaceNameLength = 60
export const defaultPlaceNameRadiusMeters = 1000
export const unsavedPlaceBackgroundLimitMilliseconds = 30 * 60_000

const coordinateDecimals = 5

function visibleCharactersOf(text: string): string[] {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(({ segment }) => segment)
}

export function visibleLengthOf(text: string): number {
  return visibleCharactersOf(text).length
}

export function firstVisibleCharacters(text: string, count: number): string {
  return visibleCharactersOf(text).slice(0, count).join('')
}

function isNameOf(text: string, maximumLength: number): boolean {
  return text.length > 0 && text === text.trim() && visibleLengthOf(text) <= maximumLength
}

export function placeCoordinateOf(coordinate: number): number {
  return Number(coordinate.toFixed(coordinateDecimals))
}

const coordinateSchema = z.pipe(z.number(), z.transform(placeCoordinateOf))

export const savedPlaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    defaultName: z.string().check(z.refine((defaultName) => isNameOf(defaultName, maximumDefaultPlaceNameLength))),
    latitude: coordinateSchema,
    longitude: coordinateSchema,
  })
  .check(
    z.refine(({ name, defaultName }) => name === defaultName || isNameOf(name, maximumPlaceNameLength)),
    z.refine(isInsideCoveredArea),
  )

export type SavedPlace = z.infer<typeof savedPlaceSchema>

export interface PlaceNameCopy {
  nearStop: (stopName: string) => string
  generic: string
}

interface NamedPoint extends GeoPoint {
  name: string
}

export function savedPlaceOf(id: string, point: GeoPoint, defaultName: string): SavedPlace | undefined {
  const place = savedPlaceSchema.safeParse({
    id,
    name: defaultName,
    defaultName,
    latitude: point.latitude,
    longitude: point.longitude,
  })

  return place.success ? place.data : undefined
}

const unseenCharacters = /[\s\p{Cf}\p{Default_Ignorable_Code_Point}]/gu

function showsNothing(text: string): boolean {
  return text.replace(unseenCharacters, '') === ''
}

export function renamedPlace<Place extends SavedPlace>(place: Place, typed: string): Place | undefined {
  const name = typed.trim()

  if (showsNothing(name) || name === place.defaultName) {
    return { ...place, name: place.defaultName }
  }

  return visibleLengthOf(name) > maximumPlaceNameLength ? undefined : { ...place, name }
}

export function defaultPlaceNameOf(point: GeoPoint, stops: readonly NamedPoint[], copy: PlaceNameCopy): string {
  let nearest: NamedPoint | undefined
  let nearestMeters = Infinity

  for (const stop of stops) {
    const meters = distanceMeters(point, stop)

    if (meters <= defaultPlaceNameRadiusMeters && meters < nearestMeters) {
      nearest = stop
      nearestMeters = meters
    }
  }

  if (nearest === undefined) {
    return copy.generic
  }

  const name = copy.nearStop(nearest.name)

  return isNameOf(name, maximumDefaultPlaceNameLength) ? name : copy.generic
}

export function isUnsavedPlaceExpired(hiddenSince: number | undefined, now: number): boolean {
  return hiddenSince !== undefined && now - hiddenSince > unsavedPlaceBackgroundLimitMilliseconds
}
