import { describe, expect, it } from 'vitest'
import belAirNearbyFixture from '../../../apps/web/e2e/fixtures/nearby.bel-air.json' with { type: 'json' }
import belAirStopBoardFixture from '../../../apps/web/e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import { nearbyBoardSchema, stopBoardSchema } from '../src/api-schema.ts'
import {
  clientStoreSchemaVersion,
  defaultClientStore,
  readClientStore,
  storedClientStoreOf,
  withMapShown,
} from '../src/client-store.ts'
import { BoardView, FavouriteKind, StartChoiceKind } from '../src/enums.ts'
import { knownTransportModes, TransportMode } from '../src/transport-mode.ts'

const accessToken = 'p6Q2v9X1s8L4m7N0b3R5t2Y8u1W4z7K0c3V6'

const departure = {
  stopId: 'ch:1:sloid:87387',
  platform: 'C',
  lineId: 'ojp:91014:_x0020_',
  directionId: 'H',
  lineCode: '14',
  mode: 'Tram',
  destination: 'P+R Bernex',
  destinationId: 'ch:1:sloid:93085',
  timetabledAt: '2026-11-19T07:44:00+01:00',
  estimatedAt: '2026-11-19T07:45:12+01:00',
  cancelled: false,
  extraTrip: false,
  tripId: '2026-11-19|ch:1:sjyid:100680:HAS-26-17-81-Lun-Ven-36300063',
  situationIds: [],
}

const stop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.2047,
  longitude: 6.143,
  modes: ['Bus', 'Tram'],
}

const nearbyBoard = {
  generatedAt: '2026-11-19T07:42:10.512+01:00',
  stops: [{ ...stop, distanceMeters: 12, walkingDistanceMeters: 20 }],
  departures: [departure],
  hiddenModes: ['Boat'],
}

const stopBoard = { ...nearbyBoard, stops: [stop] }

const storedStore = {
  schemaVersion: 1,
  accessToken,
  shownModes: ['Bus', 'Tram', 'Train', 'CableTransport'],
  lastBoard: nearbyBoard,
}

const defaults002 = { favourites: [], hiddenLines: [], boardView: BoardView.ByLine, mapShown: false }

describe('defaultClientStore (data-model ClientStore)', () => {
  it('shows every mode, has no token and no last board', () => {
    expect(defaultClientStore()).toEqual({ schemaVersion: 1, shownModes: knownTransportModes, ...defaults002 })
    expect(clientStoreSchemaVersion).toBe(1)
  })
})

describe('readClientStore (FR-014a, AS-9.5)', () => {
  it('reads a stored version 1 store', () => {
    expect(readClientStore({ ...storedStore, lastBoard: stopBoard })).toEqual({
      ...storedStore,
      lastBoard: stopBoard,
      ...defaults002,
    })
  })

  it('reads a store without a last board or token, as after the first start', () => {
    const firstStart = { schemaVersion: 1, accessToken, shownModes: ['Train'] }
    expect(readClientStore(firstStart)).toEqual({ ...firstStart, ...defaults002 })
    expect(readClientStore({ schemaVersion: 1, shownModes: ['Boat'] }).shownModes).toEqual([TransportMode.Boat])
  })

  it('reads a last board of a chosen stop, which has no distances', () => {
    expect(readClientStore({ ...storedStore, lastBoard: stopBoard }).lastBoard).toEqual(stopBoard)
  })

  it('keeps a nearby board without its distances, from which the position could be computed (review cycle 5)', () => {
    const stored = readClientStore(storedStore)
    expect(stored.lastBoard?.stops).toEqual([stop])
    expect(stored.lastBoard?.departures).toEqual([departure])
    expect(JSON.stringify(stored)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
  })

  it.each([undefined, null, 'garbage', 42, [], {}])('falls back to the defaults for %j', (stored) => {
    expect(readClientStore(stored)).toEqual(defaultClientStore())
  })

  it.each([0, 2, '1', undefined])('falls back to the defaults for the unknown schema version %j', (schemaVersion) => {
    expect(readClientStore({ ...storedStore, schemaVersion })).toEqual(defaultClientStore())
  })

  it('keeps the valid fields of a version 1 store when another field is corrupt, so the token is not lost', () => {
    const withCorruptBoard = readClientStore({ ...storedStore, lastBoard: { generatedAt: 'yesterday' } })
    expect(withCorruptBoard).not.toHaveProperty('lastBoard')
    expect(withCorruptBoard.accessToken).toBe(accessToken)
    expect(withCorruptBoard.shownModes).toHaveLength(storedStore.shownModes.length)
    const withCorruptModes = readClientStore({ ...storedStore, shownModes: 'Bus' })
    expect(withCorruptModes.shownModes).toEqual(knownTransportModes)
    expect(withCorruptModes.lastBoard).toEqual({ ...nearbyBoard, stops: [stop] })
    expect(readClientStore({ ...storedStore, accessToken: '' })).not.toHaveProperty('accessToken')
    expect(readClientStore({ ...storedStore, accessToken: 'short' })).not.toHaveProperty('accessToken')
  })

  it.each([[[]], [['Unknown']], [['Bus', 'Bus']], [['Ferry']]])(
    'falls back to every mode for the shown modes %j (FR-014: at least one mode stays on)',
    (shownModes) => {
      expect(readClientStore({ ...storedStore, shownModes }).shownModes).toEqual(knownTransportModes)
    },
  )

  it('keeps one shown mode', () => {
    expect(readClientStore({ ...storedStore, shownModes: ['Train'] }).shownModes).toEqual([TransportMode.Train])
  })

  it('never keeps a position, wherever it was stored (constitution III)', () => {
    const position = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }
    const read = readClientStore({ ...storedStore, position, lastBoard: { ...nearbyBoard, position } })
    expect(read).not.toHaveProperty('position')
    expect(read.lastBoard).not.toHaveProperty('position')
    expect(JSON.stringify(read)).not.toContain('accuracyMeters')
  })
})

const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const recordedNearby = nearbyBoardSchema.parse(belAirNearbyFixture)
const recordedStopBoard = stopBoardSchema.parse(belAirStopBoardFixture)
const belAirFavourite = { id: belAir, name: 'Genève, Bel-Air', modes: ['Bus', 'Tram'], removedFromStopList: false }
const cornavinFavourite = { id: cornavin, name: 'Genève, gare Cornavin', modes: ['Bus'], removedFromStopList: false }
const tram14 = { lineIds: ['ojp:91014:D'], lineCode: '14', mode: 'Tram' }
const belAirEntry = { kind: FavouriteKind.Stop, ...belAirFavourite }
const cornavinEntry = { kind: FavouriteKind.Stop, ...cornavinFavourite }
const favouriteChoice = { kind: StartChoiceKind.Favourite, stopId: belAir, board: recordedStopBoard }

const store002 = {
  ...storedStore,
  favourites: [belAirFavourite, cornavinFavourite],
  hiddenLines: [tram14],
  boardView: BoardView.ByStop,
  startChoice: favouriteChoice,
}

describe('readClientStore, the fields of feature 002 (data-model Client store, FR-007, FR-008d)', () => {
  it('reads a store exactly as feature 001 wrote it with the defaults of 002, keeping its token, modes and board', () => {
    const written001 = { ...storedStore, lastBoard: recordedNearby }
    const read = readClientStore(written001)

    expect(read).toEqual({
      schemaVersion: 1,
      accessToken,
      shownModes: storedStore.shownModes,
      lastBoard: {
        ...recordedNearby,
        stops: recordedNearby.stops.map(({ id, name, latitude, longitude, modes }) => ({
          id,
          name,
          latitude,
          longitude,
          modes,
        })),
      },
      ...defaults002,
    })
    expect(read).not.toHaveProperty('startChoice')
  })

  it('reads every field of a 002 store', () => {
    expect(readClientStore(store002)).toEqual({
      ...store002,
      favourites: [belAirEntry, cornavinEntry],
      mapShown: false,
      lastBoard: { ...nearbyBoard, stops: [stop] },
    })
  })

  it('keeps schemaVersion 1 (research R1: no bump, no migration)', () => {
    expect(readClientStore(store002).schemaVersion).toBe(1)
    expect(clientStoreSchemaVersion).toBe(1)
  })

  it.each([
    ['favourites', 'garbage', { favourites: [] }],
    ['hiddenLines', { lineIds: [] }, { hiddenLines: [] }],
    ['boardView', 'Sideways', { boardView: BoardView.ByLine }],
  ])('falls back alone when %s is corrupt', (field, value, fallback) => {
    const read = readClientStore({ ...store002, [field]: value })

    expect(read).toEqual({
      ...readClientStore(store002),
      ...fallback,
      ...(field === 'favourites' ? { startChoice: { kind: StartChoiceKind.Favourite, stopId: belAir } } : {}),
    })
  })

  it('falls back alone when startChoice is corrupt', () => {
    const read = readClientStore({ ...store002, startChoice: { kind: 'Elsewhere' } })

    expect(read).not.toHaveProperty('startChoice')
    expect(read.favourites).toHaveLength(2)
    expect(read.accessToken).toBe(accessToken)
  })

  it('drops favourites and hidden lines one by one', () => {
    const read = readClientStore({
      ...store002,
      favourites: [belAirFavourite, { ...cornavinFavourite, name: '' }, cornavinFavourite],
      hiddenLines: [tram14, { lineIds: ['ojp:91014:D'], lineCode: '14', mode: 'Tram' }, { lineIds: [''] }],
    })

    expect(read.favourites).toEqual([belAirEntry, cornavinEntry])
    expect(read.hiddenLines).toEqual([tram14])
  })

  it('keeps the favourite board only for its own stop', () => {
    const otherBoard = { ...recordedStopBoard, stops: [{ ...recordedStopBoard.stops[0], id: cornavin }] }
    const read = readClientStore({ ...store002, startChoice: { ...favouriteChoice, board: otherBoard } })

    expect(read.startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir })
  })

  it('drops a favourite board that holds two stops, one of them its own', () => {
    const twoStops = { ...recordedStopBoard, stops: [recordedStopBoard.stops[0], { ...stop, id: cornavin }] }
    const read = readClientStore({ ...store002, startChoice: { ...favouriteChoice, board: twoStops } })

    expect(read.startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir })
  })

  it('drops the favourite board when its stop is no longer a favourite', () => {
    const read = readClientStore({ ...store002, favourites: [cornavinFavourite] })

    expect(read.startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir })
  })

  it('drops the favourite board when its favourite is marked removed', () => {
    const read = readClientStore({ ...store002, favourites: [{ ...belAirFavourite, removedFromStopList: true }] })

    expect(read.startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir })
  })

  it('never keeps a distance in a stored board, and at most two boards', () => {
    const nearbyStop = recordedNearby.stops[0]
    const withDistances = { ...recordedStopBoard, stops: [nearbyStop] }
    const read = readClientStore({
      ...store002,
      lastBoard: recordedNearby,
      startChoice: { ...favouriteChoice, board: withDistances },
    })

    expect(JSON.stringify(read)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
    expect(JSON.stringify(read).match(/"generatedAt"/g)).toHaveLength(2)
  })

  it('drops unknown top-level fields', () => {
    expect(readClientStore({ ...store002, theme: 'dark' })).not.toHaveProperty('theme')
  })
})

const maison = {
  kind: FavouriteKind.Place,
  id: '5f0c1a52-7b1e-4c7e-9a43-0d2f6b8e4a11',
  name: 'Maison',
  defaultName: "Près de l'arrêt Bel-Air",
  latitude: 46.20431,
  longitude: 6.14207,
}
const bureau = {
  kind: FavouriteKind.Place,
  id: '0b6f2f6e-52a7-4f0b-8d0c-3c1d5a9e7f22',
  name: 'Lieu enregistré',
  defaultName: 'Lieu enregistré',
  latitude: 46.21021,
  longitude: 6.14245,
}
const store003 = { ...store002, favourites: [belAirFavourite, maison, cornavinFavourite, bureau], mapShown: true }

describe('readClientStore, the fields of feature 003 (data-model Client store, contract client-store)', () => {
  it('reads a store exactly as feature 002 wrote it, unchanged, with the map hidden', () => {
    const written002: unknown = JSON.parse(JSON.stringify(store002))
    const read = readClientStore(written002)

    expect(read).toEqual({
      ...store002,
      favourites: [belAirEntry, cornavinEntry],
      lastBoard: { ...nearbyBoard, stops: [stop] },
      mapShown: false,
    })
    expect(storedClientStoreOf(read)).toEqual({
      ...store002,
      lastBoard: { ...nearbyBoard, stops: [stop] },
      mapShown: false,
    })
  })

  it('hides the map by default', () => {
    expect(defaultClientStore().mapShown).toBe(false)
    expect(readClientStore({ schemaVersion: 1 }).mapShown).toBe(false)
  })

  it('reads the map state', () => {
    expect(readClientStore({ ...store002, mapShown: true }).mapShown).toBe(true)
    expect(readClientStore({ ...store002, mapShown: false }).mapShown).toBe(false)
  })

  it.each(['true', 1, null, {}, []])('falls back alone to a hidden map when mapShown is %j', (mapShown) => {
    expect(readClientStore({ ...store003, mapShown })).toEqual({ ...readClientStore(store003), mapShown: false })
  })

  it('reads the saved places among the favourite stops, in their order', () => {
    expect(readClientStore(store003).favourites).toEqual([belAirEntry, maison, cornavinEntry, bureau])
  })

  it('drops a place entry that cannot be read alone, keeping the token and every other field', () => {
    const read = readClientStore({
      ...store003,
      favourites: [belAirFavourite, { ...maison, latitude: 48.8566 }, { ...bureau, id: 'bureau' }, bureau, maison],
    })

    expect(read).toEqual({ ...readClientStore(store003), favourites: [belAirEntry, bureau, maison] })
    expect(read.accessToken).toBe(accessToken)
  })

  it('keeps schemaVersion 1 (research R10: no bump, an old tab would wipe the token)', () => {
    expect(readClientStore(store003).schemaVersion).toBe(1)
    expect(storedClientStoreOf(readClientStore(store003))).toHaveProperty('schemaVersion', 1)
    expect(clientStoreSchemaVersion).toBe(1)
  })

  it('keeps nothing about a map view: no centre, zoom, bearing or area (FR-002, constitution III)', () => {
    const view = { centre: { latitude: 46.2044, longitude: 6.1432 }, zoom: 15.2, bearing: 0 }
    const read = readClientStore({
      ...store003,
      mapView: view,
      mapCentre: view.centre,
      mapZoom: 15.2,
      mapArea: { south: 46.2, west: 6.13, north: 46.21, east: 6.15 },
      mapShown: true,
    })

    expect(read).toEqual(readClientStore(store003))
    expect(JSON.stringify(storedClientStoreOf(read))).not.toMatch(/mapView|mapCentre|mapZoom|mapArea|zoom|bearing/)
  })

  it('keeps the point of a saved place and nothing else of a position (constitution III as amended)', () => {
    const fix = { accuracyMeters: 12, heading: 90, position: { latitude: 46.2, longitude: 6.1 } }
    const read = readClientStore({ ...store003, favourites: [{ ...maison, ...fix }], position: fix.position })

    expect(read.favourites).toEqual([maison])
    expect(JSON.stringify(read)).not.toMatch(/accuracyMeters|heading|"position"/)
  })

  it('keeps the favourite board of a stop listed among places', () => {
    expect(readClientStore(store003).startChoice).toEqual(favouriteChoice)
    expect(readClientStore({ ...store003, favourites: [maison, bureau] }).startChoice).toEqual({
      kind: StartChoiceKind.Favourite,
      stopId: belAir,
    })
  })
})

describe('readClientStore, the reopen place and its kept board (003 FR-013a, contract client-store)', () => {
  const keptPlaceBoard = { ...nearbyBoard, stops: [stop] }
  const placeChoice = { kind: StartChoiceKind.Place, placeId: maison.id, board: nearbyBoard }

  it('reads the reopen place with its kept board, without distances', () => {
    const read = readClientStore({ ...store003, startChoice: placeChoice })

    expect(read.startChoice).toEqual({ kind: StartChoiceKind.Place, placeId: maison.id, board: keptPlaceBoard })
    expect(JSON.stringify(read.startChoice)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
  })

  it('drops the kept board when the place is no longer in the list, and keeps the choice', () => {
    const read = readClientStore({ ...store003, favourites: [belAirFavourite, bureau], startChoice: placeChoice })

    expect(read.startChoice).toEqual({ kind: StartChoiceKind.Place, placeId: maison.id })
  })

  it('writes the reopen place back as it read it', () => {
    const read = readClientStore({ ...store003, startChoice: placeChoice })
    const written: unknown = JSON.parse(JSON.stringify(storedClientStoreOf(read)))

    expect(readClientStore(written)).toEqual(read)
  })

  it('falls back alone when the place choice is unreadable', () => {
    const read = readClientStore({ ...store003, startChoice: { kind: StartChoiceKind.Place, placeId: 'Maison' } })

    expect(read).not.toHaveProperty('startChoice')
    expect(read.favourites).toHaveLength(store003.favourites.length)
  })
})

describe('storedClientStoreOf (contract client-store: the stored layout)', () => {
  it('writes the stops without a kind, as feature 002 did, and the places with theirs', () => {
    const written = storedClientStoreOf(readClientStore(store003))

    expect(written).toEqual({ ...store003, lastBoard: { ...nearbyBoard, stops: [stop] } })
    expect(Object.keys(written)).toEqual([
      'schemaVersion',
      'accessToken',
      'shownModes',
      'lastBoard',
      'favourites',
      'hiddenLines',
      'boardView',
      'mapShown',
      'startChoice',
    ])
  })

  it('writes the favourites of a 002 store byte for byte as 002 did', () => {
    const written = storedClientStoreOf(readClientStore(store002))

    expect(JSON.stringify(written.favourites)).toBe(JSON.stringify(store002.favourites))
  })

  it('reads back what it wrote', () => {
    const read = readClientStore(store003)
    const written: unknown = JSON.parse(JSON.stringify(storedClientStoreOf(read)))

    expect(readClientStore(written)).toEqual(read)
  })
})

describe('withMapShown (FR-002, AS-1.5)', () => {
  it('shows and hides the map, changing nothing else', () => {
    const store = readClientStore(store002)

    expect(withMapShown(store, true)).toEqual({ ...store, mapShown: true })
    expect(withMapShown(withMapShown(store, true), false)).toEqual(store)
  })

  it('gives the same store when the state does not change', () => {
    const store = readClientStore(store003)

    expect(withMapShown(store, true)).toBe(store)
  })
})

describe('readClientStore, the mark of feature 004 (data-model "Kept data request", FR-017)', () => {
  it('reads a store exactly as feature 003 wrote it, without the mark', () => {
    expect(readClientStore(store003)).not.toHaveProperty('keepDataAskedOnce')
    expect(defaultClientStore()).not.toHaveProperty('keepDataAskedOnce')
  })

  it('reads and keeps the mark', () => {
    const read = readClientStore({ ...store003, keepDataAskedOnce: true })

    expect(read.keepDataAskedOnce).toBe(true)
    expect(storedClientStoreOf(read).keepDataAskedOnce).toBe(true)
    expect(readClientStore({ ...store003, keepDataAskedOnce: false }).keepDataAskedOnce).toBe(false)
  })

  it.each(['true', 1, null, {}, []])('drops alone a mark that is %j', (keepDataAskedOnce) => {
    expect(readClientStore({ ...store003, keepDataAskedOnce })).toEqual(readClientStore(store003))
  })
})
