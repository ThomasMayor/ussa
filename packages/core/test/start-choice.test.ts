import { describe, expect, it } from 'vitest'
import cornavinBelAirFixture from '../../../apps/web/e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import belAirStopBoardFixture from '../../../apps/web/e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import { type NearbyBoard, type StopBoard, nearbyBoardSchema, stopBoardSchema } from '../src/api-schema.ts'
import { FavouriteKind, StartChoiceKind } from '../src/enums.ts'
import { type FavouriteStopEntry, type SavedPlaceEntry, withStopsSeen } from '../src/favourites.ts'
import {
  type AnsweredBoard,
  AnsweredBoardKind,
  readStartChoice,
  reopenChoiceOf,
  type StartChoice,
  type StartChoiceState,
  withAnsweredStartBoard,
} from '../src/start-choice.ts'
import { TransportMode } from '../src/transport-mode.ts'

const recordedNearby = nearbyBoardSchema.parse(cornavinBelAirFixture)
const recordedBelAirBoard = stopBoardSchema.parse(belAirStopBoardFixture)
const [belAirStop] = recordedBelAirBoard.stops
const belAir = belAirStop.id
const cornavin = 'ch:1:sloid:87057'
const plainpalais = 'ch:1:sloid:87907'

function favourite(id: string, removedFromStopList = false): FavouriteStopEntry {
  return { kind: FavouriteKind.Stop, id, name: `Stop ${id}`, modes: [TransportMode.Tram], removedFromStopList }
}

const maison: SavedPlaceEntry = {
  kind: FavouriteKind.Place,
  id: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
  name: 'Maison',
  defaultName: "Près de l'arrêt Bel-Air",
  latitude: 46.20431,
  longitude: 6.14207,
}

function stopBoardOf(id: string): StopBoard {
  return { ...recordedBelAirBoard, stops: [{ ...belAirStop, id }] }
}

const nearby: StartChoice = { kind: StartChoiceKind.Nearby }
const nearbyAnswer: AnsweredBoard = { kind: AnsweredBoardKind.Nearby }

function stopAnswer(board: StopBoard): AnsweredBoard {
  return { kind: AnsweredBoardKind.Stop, board }
}

function favouriteChoice(stopId: string, board?: StopBoard): StartChoice {
  return { kind: StartChoiceKind.Favourite, stopId, ...(board === undefined ? {} : { board }) }
}

describe('readStartChoice (data-model StartChoice)', () => {
  it('reads the stops nearby and a favourite with or without its board', () => {
    expect(readStartChoice(nearby)).toEqual(nearby)
    expect(readStartChoice({ kind: StartChoiceKind.Favourite, stopId: belAir })).toEqual({
      kind: StartChoiceKind.Favourite,
      stopId: belAir,
    })
    expect(readStartChoice(favouriteChoice(belAir, recordedBelAirBoard))).toEqual({
      kind: StartChoiceKind.Favourite,
      stopId: belAir,
      board: recordedBelAirBoard,
    })
  })

  it('reads an unreadable value, or an invalid stop id, as no choice', () => {
    expect(readStartChoice(undefined)).toBeUndefined()
    expect(readStartChoice('Nearby')).toBeUndefined()
    expect(readStartChoice({ kind: 'Elsewhere' })).toBeUndefined()
    expect(readStartChoice({ kind: StartChoiceKind.Favourite })).toBeUndefined()
    expect(readStartChoice({ kind: StartChoiceKind.Favourite, stopId: 'Genève, Bel-Air' })).toBeUndefined()
  })

  it('drops a board of another stop and keeps the favourite', () => {
    expect(readStartChoice({ kind: StartChoiceKind.Favourite, stopId: cornavin, board: recordedBelAirBoard })).toEqual({
      kind: StartChoiceKind.Favourite,
      stopId: cornavin,
    })
  })

  it('drops an unreadable board alone and keeps the favourite', () => {
    expect(readStartChoice({ kind: StartChoiceKind.Favourite, stopId: belAir, board: { stops: [] } })).toEqual({
      kind: StartChoiceKind.Favourite,
      stopId: belAir,
    })
  })

  it('keeps no distance in the board', () => {
    const [nearbyStop] = recordedNearby.stops

    if (nearbyStop === undefined) {
      throw new Error('The recorded nearby board has no stop')
    }

    const withDistances = { ...recordedBelAirBoard, stops: [nearbyStop] }
    const read = readStartChoice({ kind: StartChoiceKind.Favourite, stopId: belAir, board: withDistances })

    expect(JSON.stringify(read)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
  })
})

describe('reopenChoiceOf (FR-008a, AS-2.6, AS-2.7)', () => {
  it('reopens on the nearby board when no choice was made', () => {
    expect(reopenChoiceOf({ favourites: [favourite(belAir)] })).toEqual(nearby)
  })

  it('reopens on the nearby board when it was the last choice', () => {
    expect(reopenChoiceOf({ favourites: [favourite(belAir)], startChoice: nearby })).toEqual(nearby)
  })

  it('reopens on a favourite that is still a favourite and not marked removed', () => {
    const startChoice = favouriteChoice(belAir, recordedBelAirBoard)

    expect(reopenChoiceOf({ favourites: [favourite(cornavin), favourite(belAir)], startChoice })).toEqual(startChoice)
  })

  it('reopens on the nearby board when that stop is no longer a favourite', () => {
    const startChoice = favouriteChoice(belAir)

    expect(reopenChoiceOf({ favourites: [favourite(cornavin)], startChoice })).toEqual(nearby)
  })

  it('reopens on the nearby board when that favourite is marked removed from the stop list', () => {
    const startChoice = favouriteChoice(belAir)

    expect(reopenChoiceOf({ favourites: [favourite(belAir, true)], startChoice })).toEqual(nearby)
  })

  it('reopens on the nearby board when the stored choice is unreadable, an invalid stop id included', () => {
    for (const stored of ['Favourite', { kind: StartChoiceKind.Favourite, stopId: 'x' }, 42]) {
      const startChoice = readStartChoice(stored)
      const state: StartChoiceState = {
        favourites: [favourite(belAir)],
        ...(startChoice === undefined ? {} : { startChoice }),
      }

      expect(reopenChoiceOf(state)).toEqual(nearby)
    }
  })
})

describe('withAnsweredStartBoard (FR-008a, FR-008d)', () => {
  it('makes a nearby answer the reopen board and drops any favourite board', () => {
    const state: StartChoiceState = {
      favourites: [favourite(belAir)],
      startChoice: favouriteChoice(belAir, recordedBelAirBoard),
    }

    expect(withAnsweredStartBoard(state, nearbyAnswer)).toEqual({ ...state, startChoice: nearby })
  })

  it('gives the same state when the nearby board is already the reopen board', () => {
    const state: StartChoiceState = { favourites: [favourite(belAir)], startChoice: nearby }

    expect(withAnsweredStartBoard(state, nearbyAnswer)).toBe(state)
  })

  it("makes a favourite's stop board answer the reopen board, with that answer as its board", () => {
    const state: StartChoiceState = { favourites: [favourite(belAir)], startChoice: nearby }

    expect(withAnsweredStartBoard(state, stopAnswer(recordedBelAirBoard))).toEqual({
      ...state,
      startChoice: favouriteChoice(belAir, recordedBelAirBoard),
    })
  })

  it('keeps the first answer of a newly chosen favourite, replacing the board of the previous one', () => {
    const state: StartChoiceState = {
      favourites: [favourite(cornavin), favourite(plainpalais)],
      startChoice: favouriteChoice(cornavin, stopBoardOf(cornavin)),
    }

    expect(withAnsweredStartBoard(state, stopAnswer(stopBoardOf(plainpalais)))).toEqual({
      ...state,
      startChoice: favouriteChoice(plainpalais, stopBoardOf(plainpalais)),
    })
  })

  it('replaces the board of the reopen favourite with each of its answers', () => {
    const later = { ...recordedBelAirBoard, generatedAt: '2026-11-19T08:00:00+01:00' }
    const state: StartChoiceState = {
      favourites: [favourite(belAir)],
      startChoice: favouriteChoice(belAir, recordedBelAirBoard),
    }

    expect(withAnsweredStartBoard(state, stopAnswer(later)).startChoice).toEqual({
      kind: StartChoiceKind.Favourite,
      stopId: belAir,
      board: later,
    })
  })

  it('changes no choice for the answer of a stop that is not a favourite', () => {
    const state: StartChoiceState = { favourites: [favourite(cornavin)], startChoice: nearby }

    expect(withAnsweredStartBoard(state, stopAnswer(recordedBelAirBoard))).toBe(state)
  })

  it('changes no choice for a favourite still marked removed', () => {
    const state: StartChoiceState = { favourites: [favourite(belAir, true)], startChoice: nearby }

    expect(withAnsweredStartBoard(state, stopAnswer(recordedBelAirBoard))).toBe(state)
  })

  it('chooses a favourite marked removed once its answer has cleared the mark, in one update', () => {
    const state: StartChoiceState = { favourites: [favourite(belAir, true)], startChoice: nearby }
    const seen: StartChoiceState = { ...state, favourites: withStopsSeen(state.favourites, recordedBelAirBoard.stops) }

    expect(withAnsweredStartBoard(seen, stopAnswer(recordedBelAirBoard))).toEqual({
      favourites: [
        {
          kind: FavouriteKind.Stop,
          id: belAir,
          name: belAirStop.name,
          modes: belAirStop.modes,
          removedFromStopList: false,
        },
      ],
      startChoice: favouriteChoice(belAir, recordedBelAirBoard),
    })
  })

  it('takes the answer of a favourite stop listed among saved places, and leaves the places as they are', () => {
    const state: StartChoiceState = { favourites: [maison, favourite(belAir)], startChoice: nearby }
    const answered = withAnsweredStartBoard(state, stopAnswer(recordedBelAirBoard))

    expect(answered.startChoice).toEqual(favouriteChoice(belAir, recordedBelAirBoard))
    expect(answered.favourites).toBe(state.favourites)
    expect(reopenChoiceOf(answered)).toEqual(favouriteChoice(belAir, recordedBelAirBoard))
  })

  it('never takes a stop board for a list that holds only places', () => {
    const state: StartChoiceState = { favourites: [maison], startChoice: nearby }

    expect(withAnsweredStartBoard(state, stopAnswer(recordedBelAirBoard))).toBe(state)
    expect(reopenChoiceOf({ favourites: [maison], startChoice: favouriteChoice(belAir) })).toEqual(nearby)
  })

  it('keeps the other parts of the state', () => {
    const state: StartChoiceState & { accessToken: string } = {
      favourites: [favourite(belAir)],
      accessToken: 'kept',
      startChoice: nearby,
    }

    expect(withAnsweredStartBoard(state, stopAnswer(recordedBelAirBoard)).accessToken).toBe('kept')
  })
})

const bureau: SavedPlaceEntry = {
  kind: FavouriteKind.Place,
  id: '7a1d2b63-8c2f-4d8f-8b54-1e3a7c9f5b22',
  name: "Près de l'arrêt gare Cornavin",
  defaultName: "Près de l'arrêt gare Cornavin",
  latitude: 46.21021,
  longitude: 6.14244,
}
const keptNearby = {
  ...recordedNearby,
  stops: recordedNearby.stops.map(({ id, name, latitude, longitude, modes }) => ({
    id,
    name,
    latitude,
    longitude,
    modes,
  })),
}

function placeAnswer(placeId: string, board: NearbyBoard = recordedNearby): AnsweredBoard {
  return { kind: AnsweredBoardKind.Place, placeId, board }
}

describe('a saved place as the start choice (003 FR-013a, AS-3.8, data-model StartChoice and AnsweredBoard)', () => {
  it('reads a place with or without its kept board', () => {
    expect(readStartChoice({ kind: StartChoiceKind.Place, placeId: maison.id })).toEqual({
      kind: StartChoiceKind.Place,
      placeId: maison.id,
    })
    expect(readStartChoice({ kind: StartChoiceKind.Place, placeId: maison.id, board: keptNearby })).toEqual({
      kind: StartChoiceKind.Place,
      placeId: maison.id,
      board: keptNearby,
    })
  })

  it('reads a place without an id, or with an id that is no place id, as no choice', () => {
    expect(readStartChoice({ kind: StartChoiceKind.Place })).toBeUndefined()
    expect(readStartChoice({ kind: StartChoiceKind.Place, placeId: belAir })).toBeUndefined()
    expect(readStartChoice({ kind: StartChoiceKind.Place, placeId: 'Maison' })).toBeUndefined()
  })

  it('drops an unreadable board alone and keeps the place', () => {
    const sevenStops = { ...keptNearby, stops: Array.from({ length: 7 }, () => keptNearby.stops[0]) }

    for (const board of [{ stops: [] }, 'board', sevenStops]) {
      expect(readStartChoice({ kind: StartChoiceKind.Place, placeId: maison.id, board })).toEqual({
        kind: StartChoiceKind.Place,
        placeId: maison.id,
      })
    }
  })

  it('keeps no distance in the kept place board, on read and when an answer is taken', () => {
    const read = readStartChoice({ kind: StartChoiceKind.Place, placeId: maison.id, board: recordedNearby })
    const answered = withAnsweredStartBoard({ favourites: [maison] }, placeAnswer(maison.id))

    expect(JSON.stringify(recordedNearby)).toMatch(/walkingDistanceMeters/)
    expect(JSON.stringify(read)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
    expect(JSON.stringify(answered)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
  })

  it('reopens on the place while it is in the list, and on the nearby board once it is removed', () => {
    const startChoice: StartChoice = { kind: StartChoiceKind.Place, placeId: maison.id, board: keptNearby }

    expect(reopenChoiceOf({ favourites: [favourite(belAir), maison], startChoice })).toEqual(startChoice)
    expect(reopenChoiceOf({ favourites: [favourite(belAir), bureau], startChoice })).toEqual(nearby)
    expect(reopenChoiceOf({ favourites: [], startChoice })).toEqual(nearby)
  })

  it("makes a saved place's answer the reopen board, with that answer as its kept board", () => {
    const state: StartChoiceState = { favourites: [favourite(belAir), maison], startChoice: nearby }

    expect(withAnsweredStartBoard(state, placeAnswer(maison.id))).toEqual({
      ...state,
      startChoice: { kind: StartChoiceKind.Place, placeId: maison.id, board: keptNearby },
    })
  })

  it('keeps one board for the reopen favourite, stop or place: each kind replaces the other', () => {
    const onStop: StartChoiceState = {
      favourites: [favourite(belAir), maison],
      startChoice: favouriteChoice(belAir, recordedBelAirBoard),
    }
    const onPlace = withAnsweredStartBoard(onStop, placeAnswer(maison.id))

    expect(onPlace.startChoice).toEqual({ kind: StartChoiceKind.Place, placeId: maison.id, board: keptNearby })
    expect(JSON.stringify(onPlace)).not.toContain(recordedBelAirBoard.generatedAt)
    expect(withAnsweredStartBoard(onPlace, stopAnswer(recordedBelAirBoard)).startChoice).toEqual(
      favouriteChoice(belAir, recordedBelAirBoard),
    )
    expect(withAnsweredStartBoard(onPlace, nearbyAnswer).startChoice).toEqual(nearby)
  })

  it('replaces the kept board of the reopen place with each of its answers, and that of another place', () => {
    const later = { ...recordedNearby, generatedAt: '2026-11-19T08:00:00+01:00' }
    const state: StartChoiceState = {
      favourites: [maison, bureau],
      startChoice: { kind: StartChoiceKind.Place, placeId: maison.id, board: keptNearby },
    }

    expect(withAnsweredStartBoard(state, placeAnswer(maison.id, later)).startChoice).toEqual({
      kind: StartChoiceKind.Place,
      placeId: maison.id,
      board: { ...keptNearby, generatedAt: later.generatedAt },
    })
    expect(withAnsweredStartBoard(state, placeAnswer(bureau.id)).startChoice).toEqual({
      kind: StartChoiceKind.Place,
      placeId: bureau.id,
      board: keptNearby,
    })
  })

  it('changes no choice for the answer of a place that is not in the list (an unsaved place has no answer kind)', () => {
    const state: StartChoiceState = { favourites: [favourite(belAir), bureau], startChoice: nearby }

    expect(withAnsweredStartBoard(state, placeAnswer(maison.id))).toBe(state)
    expect(Object.values(AnsweredBoardKind)).toEqual(['Nearby', 'Stop', 'Place'])
  })

  it('never takes the id of a favourite stop for a place, nor the id of a place for a stop', () => {
    const state: StartChoiceState = { favourites: [favourite(belAir), maison], startChoice: nearby }

    expect(withAnsweredStartBoard(state, placeAnswer(belAir))).toBe(state)
    expect(reopenChoiceOf({ ...state, startChoice: { kind: StartChoiceKind.Place, placeId: belAir } })).toEqual(nearby)
  })
})
