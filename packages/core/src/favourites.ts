import * as z from 'zod/mini'
import { nonEmptyStringSchema, stopIdSchema, transportModeSchema } from './api-schema.ts'
import { FavouriteKind } from './enums.ts'
import { never } from './never.ts'
import { type SavedPlace, renamedPlace, savedPlaceSchema } from './places.ts'
import type { TransportMode } from './transport-mode.ts'

export enum MoveDirection {
  Up = 'Up',
  Down = 'Down',
}

export const favouriteModesSchema = z.pipe(
  z.array(transportModeSchema).check(z.minLength(1)),
  z.transform((modes) => [...new Set(modes)]),
)

export const favouriteCopyFields = {
  id: stopIdSchema,
  name: nonEmptyStringSchema,
  modes: favouriteModesSchema,
}

const favouriteStopSchema = z.object({
  ...favouriteCopyFields,
  removedFromStopList: z.boolean(),
})

export type FavouriteStop = z.infer<typeof favouriteStopSchema>
export type FavouriteStopEntry = { kind: FavouriteKind.Stop } & FavouriteStop
export type SavedPlaceEntry = { kind: FavouriteKind.Place } & SavedPlace
export type FavouriteEntry = FavouriteStopEntry | SavedPlaceEntry

export interface StopCopy {
  id: string
  name: string
  modes: readonly TransportMode[]
}

export interface RemovedFavourite {
  favourite: FavouriteEntry
  index: number
}

export interface FavouriteRemoval {
  favourites: FavouriteEntry[]
  removed: RemovedFavourite | undefined
}

const storedStopEntrySchema = z.object({
  kind: z.optional(z.literal(FavouriteKind.Stop)),
  ...favouriteStopSchema.shape,
})

const storedPlaceKindSchema = z.looseObject({ kind: z.literal(FavouriteKind.Place) })

function stopEntryOf({ id, name, modes, removedFromStopList }: FavouriteStop): FavouriteStopEntry {
  return { kind: FavouriteKind.Stop, id, name, modes, removedFromStopList }
}

function readEntry(stored: unknown): FavouriteEntry | undefined {
  if (storedPlaceKindSchema.safeParse(stored).success) {
    const place = savedPlaceSchema.safeParse(stored)

    return place.success ? { kind: FavouriteKind.Place, ...place.data } : undefined
  }

  const stop = storedStopEntrySchema.safeParse(stored)

  return stop.success ? stopEntryOf(stop.data) : undefined
}

function isSameEntry(first: FavouriteEntry, second: FavouriteEntry): boolean {
  return first.kind === second.kind && first.id === second.id
}

function uniqueModes(modes: readonly TransportMode[]): TransportMode[] {
  return [...new Set(modes)]
}

function sameModes(first: readonly TransportMode[], second: readonly TransportMode[]): boolean {
  return first.length === second.length && first.every((mode, index) => mode === second[index])
}

export function readFavourites(stored: unknown): FavouriteEntry[] {
  if (!Array.isArray(stored)) {
    return []
  }

  const entries: FavouriteEntry[] = []

  for (const item of stored) {
    const entry = readEntry(item)

    if (entry !== undefined && !entries.some((kept) => isSameEntry(kept, entry))) {
      entries.push(entry)
    }
  }

  return entries
}

export function storedFavouritesOf(entries: readonly FavouriteEntry[]): (FavouriteStop | SavedPlaceEntry)[] {
  return entries.map((entry) => {
    switch (entry.kind) {
      case FavouriteKind.Stop: {
        const { id, name, modes, removedFromStopList } = entry

        return { id, name, modes, removedFromStopList }
      }
      case FavouriteKind.Place:
        return entry
      default:
        return never(entry)
    }
  })
}

export function favouriteStopsOf(entries: readonly FavouriteEntry[]): FavouriteStopEntry[] {
  return entries.filter((entry) => entry.kind === FavouriteKind.Stop)
}

export function isFavourite(entries: readonly FavouriteEntry[], stopId: string): boolean {
  return entries.some((entry) => entry.kind === FavouriteKind.Stop && entry.id === stopId)
}

export function savedPlaceIn(entries: readonly FavouriteEntry[], placeId: string): SavedPlaceEntry | undefined {
  return entries.flatMap((entry) => (entry.kind === FavouriteKind.Place && entry.id === placeId ? [entry] : []))[0]
}

export function isReopenableFavourite(entries: readonly FavouriteEntry[], stopId: string): boolean {
  return entries.some((entry) => entry.kind === FavouriteKind.Stop && entry.id === stopId && !entry.removedFromStopList)
}

export function favouriteOf(stop: StopCopy): FavouriteStopEntry {
  return stopEntryOf({ id: stop.id, name: stop.name, modes: uniqueModes(stop.modes), removedFromStopList: false })
}

export function withFavourite(entries: FavouriteEntry[], stop: StopCopy): FavouriteEntry[] {
  if (isFavourite(entries, stop.id)) {
    return entries
  }

  return [...entries, favouriteOf(stop)]
}

export function withSavedPlace(entries: FavouriteEntry[], place: SavedPlace): FavouriteEntry[] {
  const saved = savedPlaceSchema.safeParse(place)

  if (!saved.success) {
    return entries
  }

  const entry: SavedPlaceEntry = { kind: FavouriteKind.Place, ...saved.data }

  return entries.some((kept) => isSameEntry(kept, entry)) ? entries : [...entries, entry]
}

export function withRenamedPlace(
  entries: FavouriteEntry[],
  placeId: string,
  typed: string,
): FavouriteEntry[] | undefined {
  const index = entries.findIndex((entry) => entry.kind === FavouriteKind.Place && entry.id === placeId)
  const place = entries[index]

  if (place?.kind !== FavouriteKind.Place) {
    return undefined
  }

  const renamed = renamedPlace(place, typed)

  if (renamed === undefined) {
    return undefined
  }

  if (renamed.name === place.name) {
    return entries
  }

  return entries.map((entry, at) => (at === index ? renamed : entry))
}

export function withoutFavourite(entries: FavouriteEntry[], id: string): FavouriteRemoval {
  const index = entries.findIndex((entry) => entry.id === id)
  const favourite = entries[index]

  if (favourite === undefined) {
    return { favourites: entries, removed: undefined }
  }

  return { favourites: entries.filter((_, at) => at !== index), removed: { favourite, index } }
}

export function withRestoredFavourite(entries: FavouriteEntry[], removed: RemovedFavourite): FavouriteEntry[] {
  if (entries.some((entry) => isSameEntry(entry, removed.favourite))) {
    return entries
  }

  const index = Math.min(removed.index, entries.length)

  return [...entries.slice(0, index), removed.favourite, ...entries.slice(index)]
}

export function placeAfterMove(index: number, direction: MoveDirection): number {
  switch (direction) {
    case MoveDirection.Up:
      return index - 1
    case MoveDirection.Down:
      return index + 1
    default:
      return never(direction)
  }
}

export function movedFavourite(entries: FavouriteEntry[], id: string, direction: MoveDirection): FavouriteEntry[] {
  const index = entries.findIndex((entry) => entry.id === id)
  const target = placeAfterMove(index, direction)
  const moving = entries[index]
  const swapped = entries[target]

  if (moving === undefined || swapped === undefined) {
    return entries
  }

  const moved = [...entries]
  moved[target] = moving
  moved[index] = swapped

  return moved
}

export function withStopsSeen(entries: FavouriteEntry[], stops: readonly StopCopy[]): FavouriteEntry[] {
  const seen = entries.map((entry) => {
    const stop = stops.find((candidate) => candidate.id === entry.id)

    if (entry.kind !== FavouriteKind.Stop || stop === undefined) {
      return entry
    }

    const modes = uniqueModes(stop.modes)

    if (stop.name === entry.name && sameModes(modes, entry.modes) && !entry.removedFromStopList) {
      return entry
    }

    return stopEntryOf({ id: entry.id, name: stop.name, modes, removedFromStopList: false })
  })

  return seen.some((entry, index) => entry !== entries[index]) ? seen : entries
}

export function withStopRemoved(entries: FavouriteEntry[], stopId: string): FavouriteEntry[] {
  const favourite = favouriteStopsOf(entries).find((candidate) => candidate.id === stopId)

  if (favourite === undefined || favourite.removedFromStopList) {
    return entries
  }

  return entries.map((entry) => (entry === favourite ? { ...favourite, removedFromStopList: true } : entry))
}
