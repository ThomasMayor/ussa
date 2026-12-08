import { describe, expect, it } from 'vitest'
import { FavouriteKind } from '../src/enums.ts'
import {
  type FavouriteEntry,
  type FavouriteStopEntry,
  type SavedPlaceEntry,
  MoveDirection,
  favouriteStopsOf,
  isFavourite,
  isReopenableFavourite,
  movedFavourite,
  readFavourites,
  savedPlaceIn,
  storedFavouritesOf,
  withFavourite,
  withoutFavourite,
  withRenamedPlace,
  withRestoredFavourite,
  withSavedPlace,
  withStopRemoved,
  withStopsSeen,
} from '../src/favourites.ts'
import type { SavedPlace } from '../src/places.ts'
import { TransportMode } from '../src/transport-mode.ts'

const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', modes: [TransportMode.Bus, TransportMode.Tram] }
const cornavin = { id: 'ch:1:sloid:87057', name: 'Genève, gare Cornavin', modes: [TransportMode.Bus] }
const plainpalais = { id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] }

function favourite(stop: typeof belAir, removedFromStopList = false): FavouriteStopEntry {
  return { kind: FavouriteKind.Stop, id: stop.id, name: stop.name, modes: [...stop.modes], removedFromStopList }
}

function storedStop(stop: typeof belAir, removedFromStopList = false) {
  return { id: stop.id, name: stop.name, modes: [...stop.modes], removedFromStopList }
}

const maison: SavedPlace = {
  id: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
  name: 'Maison',
  defaultName: "Près de l'arrêt Bel-Air",
  latitude: 46.20431,
  longitude: 6.14207,
}
const bureau: SavedPlace = {
  id: '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22',
  name: 'Lieu enregistré',
  defaultName: 'Lieu enregistré',
  latitude: 46.21021,
  longitude: 6.14245,
}

function place(saved: SavedPlace): SavedPlaceEntry {
  return { kind: FavouriteKind.Place, ...saved }
}

describe('favourites list entries of both kinds (data-model FavouriteEntry, FR-013, research R10)', () => {
  const entries: FavouriteEntry[] = [favourite(cornavin), place(maison), favourite(belAir, true), place(bureau)]

  it('reads stops and places in one order', () => {
    const written = [storedStop(cornavin), place(maison), { kind: 'Stop', ...storedStop(belAir, true) }, place(bureau)]

    expect(readFavourites(written)).toEqual(entries)
  })

  it('writes a stop back without its kind, so that a tab of feature 002 reads it, and a place with its kind', () => {
    expect(storedFavouritesOf(entries)).toEqual([
      storedStop(cornavin),
      place(maison),
      storedStop(belAir, true),
      place(bureau),
    ])
    expect(JSON.stringify(storedFavouritesOf([favourite(cornavin)]))).toBe(JSON.stringify([storedStop(cornavin)]))
    expect(readFavourites(storedFavouritesOf(entries))).toEqual(entries)
  })

  it('keeps the fields of a place in the order of the contract', () => {
    expect(Object.keys(readFavourites([{ ...maison, kind: 'Place', accuracyMeters: 12 }])[0] ?? {})).toEqual([
      'kind',
      'id',
      'name',
      'defaultName',
      'latitude',
      'longitude',
    ])
  })

  it('drops a second place with the same id alone', () => {
    expect(readFavourites([place(maison), storedStop(cornavin), { ...place(maison), name: 'Maison (bis)' }])).toEqual([
      place(maison),
      favourite(cornavin),
    ])
  })

  it('drops a place entry with a bad field alone, and an entry of an unknown kind', () => {
    const written = [
      place(maison),
      { ...place(bureau), id: 'bureau' },
      { ...place(bureau), name: '' },
      { ...place(bureau), name: 'a'.repeat(41) },
      { ...place(bureau), defaultName: 'a'.repeat(61) },
      { ...place(bureau), latitude: 48.8566, longitude: 2.3522 },
      { ...place(bureau), longitude: undefined },
      { ...bureau, kind: 'Address' },
      { ...storedStop(plainpalais), kind: 'Address' },
      { ...storedStop(plainpalais), kind: null },
      { ...storedStop(belAir), kind: 'Place' },
      { ...bureau },
      storedStop(cornavin),
    ]

    expect(readFavourites(written)).toEqual([place(maison), favourite(cornavin)])
  })

  it('reads 30 entries mixing both kinds', () => {
    const written = Array.from({ length: 30 }, (_, index) =>
      index % 2 === 0
        ? storedStop({ ...belAir, id: `ch:1:sloid:${String(80000 + index)}`, name: `Arrêt ${String(index)}` })
        : place({
            ...maison,
            id: `5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a${String(10 + index)}`,
            name: `Lieu ${String(index)}`,
          }),
    )
    const read = readFavourites(written)

    expect(read).toHaveLength(30)
    expect(read.map(({ kind }) => kind)).toEqual(
      Array.from({ length: 30 }, (_, index) => (index % 2 === 0 ? FavouriteKind.Stop : FavouriteKind.Place)),
    )
  })

  it('gives the stops only, in their order', () => {
    expect(favouriteStopsOf(entries)).toEqual([favourite(cornavin), favourite(belAir, true)])
    expect(favouriteStopsOf([place(maison)])).toEqual([])
  })

  it('tells a favourite stop by its id among places', () => {
    expect(isFavourite(entries, belAir.id)).toBe(true)
    expect(isFavourite(entries, maison.id)).toBe(false)
    expect(isFavourite([place(maison)], belAir.id)).toBe(false)
  })

  it('tells a favourite stop that can be the reopen board: listed and not marked removed', () => {
    expect(isReopenableFavourite(entries, cornavin.id)).toBe(true)
    expect(isReopenableFavourite(entries, belAir.id)).toBe(false)
    expect(isReopenableFavourite(entries, plainpalais.id)).toBe(false)
    expect(isReopenableFavourite(entries, maison.id)).toBe(false)
  })

  it('appends a marked stop after the places', () => {
    expect(withFavourite(entries, plainpalais)).toEqual([...entries, favourite(plainpalais)])
  })
})

describe('withSavedPlace (FR-011)', () => {
  it('appends the place at the end of the list', () => {
    expect(withSavedPlace([favourite(cornavin), place(maison)], bureau)).toEqual([
      favourite(cornavin),
      place(maison),
      place(bureau),
    ])
    expect(withSavedPlace([], maison)).toEqual([place(maison)])
  })

  it('keeps only the fields of a place', () => {
    const withMore = { ...maison, accuracyMeters: 12 }

    expect(Object.keys(withSavedPlace([], withMore)[0] ?? {})).toEqual([
      'kind',
      'id',
      'name',
      'defaultName',
      'latitude',
      'longitude',
    ])
  })

  it('rounds the point of the place to 5 decimals', () => {
    expect(withSavedPlace([], { ...maison, latitude: 46.204312345, longitude: 6.142067891 })).toEqual([
      place({ ...maison, latitude: 46.20431, longitude: 6.14207 }),
    ])
    expect(readFavourites([{ ...place(maison), latitude: 46.204312345 }])).toEqual([place(maison)])
  })

  it('changes nothing for a place already in the list, or one the store would not read back', () => {
    const entries = [place(maison)]

    expect(withSavedPlace(entries, { ...maison, name: 'Maison (bis)' })).toBe(entries)
    expect(withSavedPlace(entries, { ...bureau, latitude: 48.8566 })).toBe(entries)
    expect(withSavedPlace(entries, { ...bureau, name: 'a'.repeat(41) })).toBe(entries)
  })
})

describe('savedPlaceIn (003 FR-013a: a place is found by its id, among places only)', () => {
  const entries: FavouriteEntry[] = [favourite(belAir), place(maison), favourite(cornavin), place(bureau)]

  it('gives the saved place of that id', () => {
    expect(savedPlaceIn(entries, bureau.id)).toEqual(place(bureau))
  })

  it('gives nothing for an id that is not in the list, and never a stop', () => {
    expect(savedPlaceIn(entries, '9c0f1a52-7b1e-4c7e-9a43-0d2f6b8e4a33')).toBeUndefined()
    expect(savedPlaceIn(entries, belAir.id)).toBeUndefined()
    expect(savedPlaceIn([], maison.id)).toBeUndefined()
  })
})

describe('withRenamedPlace (FR-012, AS-3.2)', () => {
  const entries: FavouriteEntry[] = [favourite(cornavin), place(maison), place(bureau)]

  it('renames that place alone, in its place in the list', () => {
    expect(withRenamedPlace(entries, maison.id, ' Chez moi ')).toEqual([
      favourite(cornavin),
      place({ ...maison, name: 'Chez moi' }),
      place(bureau),
    ])
  })

  it('gives back the default name for an empty name', () => {
    expect(withRenamedPlace(entries, maison.id, '')).toEqual([
      favourite(cornavin),
      place({ ...maison, name: maison.defaultName }),
      place(bureau),
    ])
  })

  it('gives the same list for an unchanged name', () => {
    expect(withRenamedPlace(entries, maison.id, 'Maison')).toBe(entries)
    expect(withRenamedPlace(entries, bureau.id, '')).toBe(entries)
  })

  it('gives no list for a refused name, an unknown place or a stop', () => {
    expect(withRenamedPlace(entries, maison.id, 'a'.repeat(41))).toBeUndefined()
    expect(withRenamedPlace(entries, '9c0f1a52-7b1e-4c7e-9a43-0d2f6b8e4a33', 'Bureau')).toBeUndefined()
    expect(withRenamedPlace(entries, cornavin.id, 'Bureau')).toBeUndefined()
  })
})

describe("002's list rules on entries of both kinds (AS-3.4, FR-013)", () => {
  const entries: FavouriteEntry[] = [favourite(cornavin), place(maison), favourite(belAir), place(bureau)]

  it('removes a place and gives it back with its index, as a stop', () => {
    expect(withoutFavourite(entries, maison.id)).toEqual({
      favourites: [favourite(cornavin), favourite(belAir), place(bureau)],
      removed: { favourite: place(maison), index: 1 },
    })
  })

  it('restores a removed place at the same index, and a removed stop between places', () => {
    for (const id of [maison.id, belAir.id, bureau.id, cornavin.id]) {
      const { favourites: after, removed } = withoutFavourite(entries, id)

      expect(removed).toBeDefined()

      if (removed !== undefined) {
        expect(withRestoredFavourite(after, removed)).toEqual(entries)
        expect(withRestoredFavourite(entries, removed)).toBe(entries)
      }
    }
  })

  it('moves a place up and down by one place, past a stop', () => {
    expect(movedFavourite(entries, maison.id, MoveDirection.Up)).toEqual([
      place(maison),
      favourite(cornavin),
      favourite(belAir),
      place(bureau),
    ])
    expect(movedFavourite(entries, maison.id, MoveDirection.Down)).toEqual([
      favourite(cornavin),
      favourite(belAir),
      place(maison),
      place(bureau),
    ])
  })

  it('moves a stop past a place, and nothing past either end', () => {
    expect(movedFavourite(entries, belAir.id, MoveDirection.Down)).toEqual([
      favourite(cornavin),
      place(maison),
      place(bureau),
      favourite(belAir),
    ])
    expect(movedFavourite(entries, bureau.id, MoveDirection.Down)).toBe(entries)
    expect(movedFavourite(entries, cornavin.id, MoveDirection.Up)).toBe(entries)
  })

  it('updates the stop copies and leaves the places as they are', () => {
    const renamed = { ...belAir, name: 'Genève, Bel-Air Cité' }
    const seen = withStopsSeen(entries, [renamed, cornavin])

    expect(seen).toEqual([
      favourite(cornavin),
      place(maison),
      { ...favourite(belAir), name: 'Genève, Bel-Air Cité' },
      place(bureau),
    ])
    expect(seen[1]).toBe(entries[1])
    expect(withStopsSeen([place(maison)], [belAir])).toEqual([place(maison)])
  })

  it('gives the same list when an answer changes no stop of a list holding places', () => {
    expect(withStopsSeen(entries, [belAir, cornavin, plainpalais])).toBe(entries)
  })

  it('marks a stop as removed and never a place', () => {
    expect(withStopRemoved(entries, belAir.id)).toEqual([
      favourite(cornavin),
      place(maison),
      favourite(belAir, true),
      place(bureau),
    ])
    expect(withStopRemoved(entries, maison.id)).toBe(entries)
  })
})
