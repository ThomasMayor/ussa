import { describe, expect, it } from 'vitest'
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import belAirStopBoardFixture from '../../../apps/web/e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import { nearbyBoardSchema, stopBoardSchema } from '../src/api-schema.ts'
import { FavouriteKind } from '../src/enums.ts'
import {
  type FavouriteStopEntry,
  MoveDirection,
  favouriteOf,
  isFavourite,
  movedFavourite,
  readFavourites,
  withFavourite,
  withoutFavourite,
  withRestoredFavourite,
  withStopRemoved,
  withStopsSeen,
} from '../src/favourites.ts'
import { TransportMode } from '../src/transport-mode.ts'

const belAir = { id: 'ch:1:sloid:87387', name: 'Genève, Bel-Air', modes: [TransportMode.Bus, TransportMode.Tram] }
const cornavin = { id: 'ch:1:sloid:87057', name: 'Genève, gare Cornavin', modes: [TransportMode.Bus] }
const plainpalais = { id: 'ch:1:sloid:87907', name: 'Genève, Plainpalais', modes: [TransportMode.Tram] }
const annemasse = { id: '8774500', name: 'Annemasse', modes: [TransportMode.Train, TransportMode.Unknown] }

function favourite(stop: typeof belAir, removedFromStopList = false): FavouriteStopEntry {
  return { kind: FavouriteKind.Stop, id: stop.id, name: stop.name, modes: [...stop.modes], removedFromStopList }
}

function storedStop(stop: typeof belAir, removedFromStopList = false) {
  return { id: stop.id, name: stop.name, modes: [...stop.modes], removedFromStopList }
}

const recordedNearby = nearbyBoardSchema.parse(cornavinBelAirFixture)
const recordedStopBoard = stopBoardSchema.parse(belAirStopBoardFixture)
const [recordedBelAir, recordedCornavin] = recordedNearby.stops

function required<Value>(value: Value | undefined): Value {
  if (value === undefined) {
    throw new Error('The recorded fixture lacks this stop')
  }

  return value
}

describe('readFavourites (data-model FavouriteStop, FR-003, FR-007)', () => {
  it('reads valid favourites in their stored order', () => {
    const entries = [favourite(cornavin), favourite(belAir, true), favourite(annemasse)]

    expect(readFavourites(entries)).toEqual(entries)
  })

  it('reads an entry without a kind, as feature 002 wrote it, as a stop', () => {
    expect(readFavourites([storedStop(cornavin), storedStop(belAir, true)])).toEqual([
      favourite(cornavin),
      favourite(belAir, true),
    ])
  })

  it('reads anything that is not a list as no favourite', () => {
    expect(readFavourites(undefined)).toEqual([])
    expect(readFavourites({ id: belAir.id })).toEqual([])
    expect(readFavourites('ch:1:sloid:87387')).toEqual([])
  })

  it('drops each invalid item alone and keeps the others', () => {
    const stored = [
      favourite(belAir),
      { ...favourite(cornavin), id: 'Genève' },
      { ...favourite(plainpalais), name: '' },
      { ...favourite(annemasse), modes: [] },
      { ...favourite(cornavin), modes: ['Rocket'] },
      { ...favourite(cornavin), removedFromStopList: 'no' },
      favourite(plainpalais),
    ]

    expect(readFavourites(stored)).toEqual([favourite(belAir), favourite(plainpalais)])
  })

  it('keeps the first favourite of an id and drops a later one alone', () => {
    const stored = [favourite(belAir), favourite(cornavin), { ...favourite(belAir), name: 'Bel-Air (old)' }]

    expect(readFavourites(stored)).toEqual([favourite(belAir), favourite(cornavin)])
  })

  it('keeps Unknown among the modes and drops a mode given twice instead of refusing the favourite', () => {
    const stored = [{ ...favourite(annemasse), modes: ['Train', 'Unknown', 'Train'] }]

    expect(readFavourites(stored)).toEqual([favourite(annemasse)])
  })

  it('keeps no coordinates or distances', () => {
    expect(readFavourites([{ ...recordedBelAir, removedFromStopList: false }])).toEqual([
      { kind: FavouriteKind.Stop, id: belAir.id, name: belAir.name, modes: belAir.modes, removedFromStopList: false },
    ])
    expect(Object.keys(readFavourites([{ ...recordedBelAir, removedFromStopList: false }])[0] ?? {})).toEqual([
      'kind',
      'id',
      'name',
      'modes',
      'removedFromStopList',
    ])
  })

  it('reads 30 favourites', () => {
    const stored = Array.from({ length: 30 }, (_, index) =>
      favourite({ ...belAir, id: `ch:1:sloid:${String(80000 + index)}`, name: `Arrêt ${String(index)}` }),
    )

    expect(readFavourites(stored)).toHaveLength(30)
  })
})

describe('withFavourite (AS-1.1, AS-1.3, edge case "marked twice")', () => {
  it('appends a stop at the end, not marked as removed', () => {
    expect(withFavourite([favourite(cornavin)], belAir)).toEqual([favourite(cornavin), favourite(belAir)])
  })

  it('keeps only the id, the name and the modes of a nearby stop', () => {
    expect(withFavourite([], required(recordedBelAir))).toEqual([favourite(belAir)])
    expect(favouriteOf(required(recordedBelAir))).toEqual(favourite(belAir))
  })

  it('takes the stop of a recorded stop board', () => {
    const [stop] = recordedStopBoard.stops

    expect(withFavourite([], stop)).toEqual([favourite(belAir)])
  })

  it('changes nothing when the stop is already a favourite', () => {
    const favourites = [favourite(belAir, true), favourite(cornavin)]

    expect(withFavourite(favourites, { ...belAir, name: 'Bel-Air renamed' })).toBe(favourites)
  })

  it('drops a mode given twice in the copy', () => {
    expect(withFavourite([], { ...annemasse, modes: [TransportMode.Train, TransportMode.Train] })).toEqual([
      { ...favourite(annemasse), modes: [TransportMode.Train] },
    ])
  })
})

describe('isFavourite', () => {
  it('tells a favourite by its id', () => {
    expect(isFavourite([favourite(belAir)], belAir.id)).toBe(true)
    expect(isFavourite([favourite(belAir)], cornavin.id)).toBe(false)
  })
})

describe('withoutFavourite and withRestoredFavourite (AS-3.1, FR-006)', () => {
  const favourites = [favourite(belAir), favourite(cornavin, true), favourite(plainpalais)]

  it('removes a favourite and gives it back with its index', () => {
    expect(withoutFavourite(favourites, cornavin.id)).toEqual({
      favourites: [favourite(belAir), favourite(plainpalais)],
      removed: { favourite: favourite(cornavin, true), index: 1 },
    })
  })

  it('removes nothing for a stop that is not a favourite', () => {
    const outcome = withoutFavourite(favourites, annemasse.id)

    expect(outcome.favourites).toBe(favourites)
    expect(outcome.removed).toBeUndefined()
  })

  it('restores a removed favourite at the same index, its removed mark included', () => {
    const { favourites: after, removed } = withoutFavourite(favourites, cornavin.id)

    expect(removed).toBeDefined()

    if (removed !== undefined) {
      expect(withRestoredFavourite(after, removed)).toEqual(favourites)
    }
  })

  it('restores the first and the last favourite at their places', () => {
    for (const stopId of [belAir.id, plainpalais.id]) {
      const { favourites: after, removed } = withoutFavourite(favourites, stopId)

      expect(removed).toBeDefined()

      if (removed !== undefined) {
        expect(withRestoredFavourite(after, removed)).toEqual(favourites)
      }
    }
  })

  it('restores at the end when the list became shorter, and never twice', () => {
    const removed = { favourite: favourite(annemasse), index: 7 }

    expect(withRestoredFavourite([favourite(belAir)], removed)).toEqual([favourite(belAir), favourite(annemasse)])

    const present = [favourite(annemasse)]

    expect(withRestoredFavourite(present, removed)).toBe(present)
  })
})

describe('movedFavourite (AS-3.2, FR-006)', () => {
  const favourites = [favourite(belAir), favourite(cornavin), favourite(plainpalais)]

  it('moves a favourite up and down by one place', () => {
    expect(movedFavourite(favourites, cornavin.id, MoveDirection.Up)).toEqual([
      favourite(cornavin),
      favourite(belAir),
      favourite(plainpalais),
    ])
    expect(movedFavourite(favourites, cornavin.id, MoveDirection.Down)).toEqual([
      favourite(belAir),
      favourite(plainpalais),
      favourite(cornavin),
    ])
  })

  it('changes nothing at either end or for an unknown stop', () => {
    expect(movedFavourite(favourites, belAir.id, MoveDirection.Up)).toBe(favourites)
    expect(movedFavourite(favourites, plainpalais.id, MoveDirection.Down)).toBe(favourites)
    expect(movedFavourite(favourites, annemasse.id, MoveDirection.Up)).toBe(favourites)
  })
})

describe('withStopsSeen (FR-003a, FR-005)', () => {
  it('updates the name and the modes of a favourite from an answer, keeping the order', () => {
    const favourites = [favourite(cornavin), favourite(belAir)]
    const renamed = { ...belAir, name: 'Genève, Bel-Air Cité', modes: [TransportMode.Tram] }

    expect(withStopsSeen(favourites, [renamed])).toEqual([
      favourite(cornavin),
      {
        kind: FavouriteKind.Stop,
        id: belAir.id,
        name: 'Genève, Bel-Air Cité',
        modes: [TransportMode.Tram],
        removedFromStopList: false,
      },
    ])
  })

  it('clears the removed mark of a favourite the answer carries again', () => {
    expect(withStopsSeen([favourite(belAir, true)], [belAir])).toEqual([favourite(belAir)])
  })

  it('gives the same list when nothing changes', () => {
    const favourites = [favourite(belAir), favourite(cornavin)]

    expect(withStopsSeen(favourites, [belAir, plainpalais])).toBe(favourites)
    expect(withStopsSeen(favourites, [])).toBe(favourites)
  })

  it('never adds a stop that is not a favourite', () => {
    expect(withStopsSeen([favourite(cornavin)], [belAir, plainpalais])).toEqual([favourite(cornavin)])
  })

  it('takes the stops of a recorded nearby answer and of a recorded stop board', () => {
    const favourites = [{ ...favourite(belAir, true), name: 'Bel-Air (old)' }, favourite(plainpalais)]

    expect(withStopsSeen(favourites, recordedNearby.stops)).toEqual([favourite(belAir), favourite(plainpalais)])
    expect(withStopsSeen(favourites, recordedStopBoard.stops)).toEqual([favourite(belAir), favourite(plainpalais)])
  })

  it('reads the recorded Cornavin stop with its recorded modes', () => {
    expect(withStopsSeen([favourite(cornavin)], recordedNearby.stops)).toEqual([
      { ...favourite(cornavin), modes: required(recordedCornavin).modes },
    ])
  })
})

describe('withStopRemoved (AS-1.5, FR-005)', () => {
  it('marks only that favourite as removed and keeps it in the list', () => {
    expect(withStopRemoved([favourite(belAir), favourite(cornavin)], cornavin.id)).toEqual([
      favourite(belAir),
      favourite(cornavin, true),
    ])
  })

  it('gives the same list when already marked or not a favourite', () => {
    const favourites = [favourite(belAir, true)]

    expect(withStopRemoved(favourites, belAir.id)).toBe(favourites)
    expect(withStopRemoved(favourites, cornavin.id)).toBe(favourites)
  })
})
