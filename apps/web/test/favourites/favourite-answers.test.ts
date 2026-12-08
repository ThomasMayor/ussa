import {
  ApiErrorCode,
  BoardScreenState,
  type ClientStore,
  defaultClientStore,
  type FavouriteEntry,
  FavouriteKind,
  type FavouriteStopEntry,
  favouriteStopsOf,
  type StartChoice,
  nearbyBoardSchema,
  type NearbyRequest,
  SearchRadius,
  StartChoiceKind,
  stopBoardSchema,
  TransportMode,
} from '@nearby-departures/core'
import { describe, expect, it, vi } from 'vitest'
import cornavinBelAirFixture from '../../e2e/fixtures/nearby.cornavin-bel-air.json' with { type: 'json' }
import belAirStopBoardFixture from '../../e2e/fixtures/stop-board.bel-air.json' with { type: 'json' }
import { type ApiResult, ApiOutcome } from '../../src/api/api-client.ts'
import {
  type BoardApi,
  NearbyOriginKind,
  riderOrigin,
  withFavouriteAnswers,
} from '../../src/favourites/favourite-answers.ts'
import type { DeviceStore } from '../../src/platform/device-store.ts'
import { createClientStorage } from '../../src/storage/client-store.ts'
import { asksNothing } from '../support/client-storage.ts'
import { bureau, maison } from '../support/places.ts'

const nearbyBoard = nearbyBoardSchema.parse(cornavinBelAirFixture)
const belAirBoard = stopBoardSchema.parse(belAirStopBoardFixture)
const belAir = 'ch:1:sloid:87387'
const cornavin = 'ch:1:sloid:87057'
const plainpalais = 'ch:1:sloid:87907'
const request: NearbyRequest = {
  latitude: 46.2,
  longitude: 6.14,
  radiusMeters: SearchRadius.Nearby,
  maxStops: 6,
  hiddenModes: [],
}

function favourite(id: string, removedFromStopList = false, name = 'Old name'): FavouriteStopEntry {
  return { kind: FavouriteKind.Stop, id, name, modes: [TransportMode.Tram], removedFromStopList }
}

function ok<Value>(value: Value): ApiResult<Value> {
  return { outcome: ApiOutcome.Ok, value }
}

function failed(
  state:
    | BoardScreenState.StopNotFound
    | BoardScreenState.Offline
    | BoardScreenState.ServerError
    | BoardScreenState.QuotaReached
    | BoardScreenState.ProviderUnavailable
    | BoardScreenState.NotActivated,
  code?: ApiErrorCode,
): ApiResult<never> {
  return { outcome: ApiOutcome.Failed, state, ...(code === undefined ? {} : { code }) }
}

interface Harness {
  client: BoardApi
  read: () => ClientStore
  saves: string[]
  refuse: (value: boolean) => void
}

function harness(store: ClientStore, answers: Partial<BoardApi>): Harness {
  const saves: string[] = []
  let refusing = false
  const device: DeviceStore = {
    load: () => Promise.resolve(JSON.stringify(store)),
    save: (text) => {
      if (refusing) {
        return Promise.resolve(false)
      }

      saves.push(text)

      return Promise.resolve(true)
    },
    onChangedElsewhere: () => () => undefined,
    keepData: asksNothing,
  }
  const storage = createClientStorage(device, JSON.stringify(store))
  const inner: BoardApi = {
    nearby: vi.fn(() => Promise.resolve(ok(nearbyBoard))),
    searchStops: vi.fn(() => Promise.resolve(ok({ stops: belAirBoard.stops }))),
    stopBoard: vi.fn(() => Promise.resolve(ok(belAirBoard))),
    ...answers,
  }

  return {
    client: withFavouriteAnswers(inner, storage),
    read: () => storage.read(),
    saves,
    refuse: (value) => {
      refusing = value
    },
  }
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const withFavourites = (...favourites: FavouriteEntry[]): ClientStore => ({ ...defaultClientStore(), favourites })
const nearbyChoice: StartChoice = { kind: StartChoiceKind.Nearby }
const belAirChoice: StartChoice = { kind: StartChoiceKind.Favourite, stopId: belAir, board: belAirBoard }

describe('withFavouriteAnswers (research R4, R5; FR-003a, FR-005, FR-007, FR-008a, FR-008d)', () => {
  it('refreshes the copies of favourites from a nearby answer and makes Nearby the reopen board', async () => {
    const { client, read } = harness(withFavourites(favourite(belAir), favourite(plainpalais)), {})

    await client.nearby(request)
    await settled()

    expect(read().favourites).toEqual([
      {
        kind: FavouriteKind.Stop,
        id: belAir,
        name: 'Genève, Bel-Air',
        modes: [TransportMode.Bus, TransportMode.Tram],
        removedFromStopList: false,
      },
      favourite(plainpalais),
    ])
    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
  })

  it('refreshes the copies from an answer around an unsaved place without making it the reopen board (003 FR-010b)', async () => {
    const favouriteBoard: StartChoice = { kind: StartChoiceKind.Favourite, stopId: plainpalais }
    const { client, read } = harness(
      { ...withFavourites(favourite(belAir), favourite(plainpalais)), startChoice: favouriteBoard },
      {},
    )

    await client.nearby(request, undefined, { kind: NearbyOriginKind.UnsavedPlace })
    await settled()

    expect(read().favourites[0]).toMatchObject({ id: belAir, name: 'Genève, Bel-Air' })
    expect(read().startChoice).toEqual(favouriteBoard)

    await client.nearby(request, undefined, riderOrigin)
    await settled()
    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
  })

  it('makes the answer around a saved place its kept board and the reopen board, without distances (003 FR-013a)', async () => {
    const { client, read } = harness({ ...withFavourites(favourite(belAir), maison), startChoice: belAirChoice }, {})

    await client.nearby(request, undefined, { kind: NearbyOriginKind.SavedPlace, placeId: maison.id })
    await settled()

    const choice = read().startChoice
    expect(choice).toMatchObject({ kind: StartChoiceKind.Place, placeId: maison.id })
    expect(JSON.stringify(choice)).toContain(nearbyBoard.generatedAt)
    expect(JSON.stringify(choice)).not.toMatch(/distanceMeters|walkingDistanceMeters/)
    expect(JSON.stringify(read())).not.toContain(belAirBoard.generatedAt)
    expect(read().favourites[0]).toMatchObject({ id: belAir, name: 'Genève, Bel-Air' })
  })

  it('changes no reopen board for the answer of a saved place that left the list meanwhile', async () => {
    const { client, read } = harness({ ...withFavourites(favourite(belAir), bureau), startChoice: belAirChoice }, {})

    await client.nearby(request, undefined, { kind: NearbyOriginKind.SavedPlace, placeId: maison.id })
    await settled()

    expect(read().startChoice).toEqual(belAirChoice)
  })

  it('sends the same request whatever the origin: the place is told to nobody', async () => {
    const nearby = vi.fn<BoardApi['nearby']>(() => Promise.resolve(ok(nearbyBoard)))
    const { client } = harness(withFavourites(), { nearby })

    await client.nearby(request, undefined, { kind: NearbyOriginKind.UnsavedPlace })
    await client.nearby(request, undefined, { kind: NearbyOriginKind.SavedPlace, placeId: maison.id })

    expect(nearby.mock.calls).toEqual([
      [request, undefined],
      [request, undefined],
    ])
    expect(JSON.stringify(nearby.mock.calls)).not.toMatch(/Maison|5f0c1a52/)
  })

  it('refreshes the copies from a search answer without changing the choice', async () => {
    const store = { ...withFavourites(favourite(belAir)), startChoice: nearbyChoice }
    const { client, read } = harness(store, {})

    await client.searchStops('bel', undefined)
    await settled()

    expect(read().favourites[0]?.name).toBe('Genève, Bel-Air')
    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
  })

  it("makes a favourite's stop board answer the reopen board, with that answer kept, the first answer included", async () => {
    const { client, read } = harness(withFavourites(favourite(belAir)), {})

    await client.stopBoard(belAir)
    await settled()

    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir, board: belAirBoard })
  })

  it('clears the removed mark first, then makes that favourite the reopen board, in one update', async () => {
    const { client, read, saves } = harness(withFavourites(favourite(belAir, true)), {})

    await client.stopBoard(belAir)
    await settled()

    expect(favouriteStopsOf(read().favourites)[0]?.removedFromStopList).toBe(false)
    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir, board: belAirBoard })
    expect(saves).toHaveLength(1)
  })

  it('marks a favourite removed on StopNotFound and drops its kept board', async () => {
    const store = {
      ...withFavourites(favourite(belAir)),
      startChoice: belAirChoice,
    }
    const { client, read } = harness(store, {
      stopBoard: () => Promise.resolve(failed(BoardScreenState.StopNotFound, ApiErrorCode.InvalidRequest)),
    })

    await client.stopBoard(belAir)
    await settled()

    expect(favouriteStopsOf(read().favourites)[0]?.removedFromStopList).toBe(true)
    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir })
  })

  it('changes no choice for a stop that is not a favourite, and writes nothing when nothing changed', async () => {
    const store = { ...withFavourites(favourite(cornavin)), startChoice: nearbyChoice }
    const { client, read, saves } = harness(store, {})

    await client.stopBoard(belAir)
    await settled()

    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
    expect(saves).toEqual([])
  })

  it.each([
    ['400', failed(BoardScreenState.ServerError, ApiErrorCode.InvalidRequest)],
    ['the stop index unavailable', failed(BoardScreenState.ServerError, ApiErrorCode.StopIndexUnavailable)],
    ['offline', failed(BoardScreenState.Offline)],
    ['quota', failed(BoardScreenState.QuotaReached, ApiErrorCode.QuotaReached)],
    ['the provider', failed(BoardScreenState.ProviderUnavailable, ApiErrorCode.ProviderUnavailable)],
    ['not activated', failed(BoardScreenState.NotActivated, ApiErrorCode.Unauthorized)],
  ])('changes nothing on a stop board failure: %s', async (_, answer) => {
    const store = { ...withFavourites(favourite(belAir)), startChoice: nearbyChoice }
    const { client, read, saves } = harness(store, {
      stopBoard: () => Promise.resolve(answer),
      nearby: () => Promise.resolve(answer),
    })

    await client.stopBoard(belAir)
    await client.nearby(request)
    await settled()

    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
    expect(read().favourites).toEqual([favourite(belAir)])
    expect(saves).toEqual([])
  })

  it('changes nothing for an answer that comes after its request was cancelled', async () => {
    const store = { ...withFavourites(favourite(belAir)), startChoice: nearbyChoice }
    const { client, read, saves } = harness(store, {})
    const cancelled = new AbortController()
    cancelled.abort()

    await client.stopBoard(belAir, cancelled.signal)
    await client.nearby(request, cancelled.signal)
    await client.searchStops('bel', undefined, cancelled.signal)
    await settled()

    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Nearby })
    expect(saves).toEqual([])
  })

  it('passes every result through unchanged', async () => {
    const notFound = failed(BoardScreenState.StopNotFound, ApiErrorCode.InvalidRequest)
    const { client } = harness(withFavourites(favourite(belAir)), { stopBoard: () => Promise.resolve(notFound) })

    await expect(client.stopBoard(belAir)).resolves.toBe(notFound)
    await expect(client.nearby(request)).resolves.toEqual(ok(nearbyBoard))
  })

  it('says nothing and changes nothing on screen when the device refuses the write', async () => {
    const { client, read, refuse } = harness(withFavourites(favourite(belAir)), {})
    refuse(true)

    await expect(client.stopBoard(belAir)).resolves.toEqual(ok(belAirBoard))
    await settled()

    expect(read()).toEqual(withFavourites(favourite(belAir)))
  })
})

describe('withFavouriteAnswers, a store holding saved places (003 FR-013, FR-014, research R10)', () => {
  const withPlaces = (): ClientStore => withFavourites(maison, favourite(belAir), bureau, favourite(plainpalais))

  it('refreshes the stop copies from a nearby answer and leaves the places as they are, in their places', async () => {
    const { client, read } = harness(withPlaces(), {})

    await client.nearby(request)
    await settled()

    expect(read().favourites).toEqual([
      maison,
      { ...favourite(belAir), name: 'Genève, Bel-Air', modes: [TransportMode.Bus, TransportMode.Tram] },
      bureau,
      favourite(plainpalais),
    ])
  })

  it('keeps the places through a search answer, a stop board answer and a stop that is gone', async () => {
    const { client, read } = harness(withPlaces(), {})

    await client.searchStops('bel', undefined)
    await client.stopBoard(belAir)
    await settled()

    expect(read().favourites.filter(({ kind }) => kind === FavouriteKind.Place)).toEqual([maison, bureau])
    expect(read().startChoice).toEqual({ kind: StartChoiceKind.Favourite, stopId: belAir, board: belAirBoard })

    const gone = harness(withPlaces(), {
      stopBoard: () => Promise.resolve(failed(BoardScreenState.StopNotFound, ApiErrorCode.InvalidRequest)),
    })

    await gone.client.stopBoard(belAir)
    await settled()

    expect(gone.read().favourites).toEqual([maison, favourite(belAir, true), bureau, favourite(plainpalais)])
  })

  it('writes the stops as feature 002 did, without a kind, and each place with its kind and its point', async () => {
    const { client, saves } = harness(withPlaces(), {})

    await client.nearby(request)
    await settled()

    const written: unknown = JSON.parse(saves[0] ?? '{}')

    expect(written).toMatchObject({
      favourites: [
        maison,
        { id: belAir, name: 'Genève, Bel-Air', modes: ['Bus', 'Tram'], removedFromStopList: false },
        bureau,
        { id: plainpalais, name: 'Old name', modes: ['Tram'], removedFromStopList: false },
      ],
    })
    expect(saves[0]).not.toContain('"kind":"Stop"')
  })

  it('writes nothing when an answer changes no stop of a list holding places', async () => {
    const store = {
      ...withFavourites(maison, favourite(cornavin, false, 'Genève, gare Cornavin')),
      startChoice: nearbyChoice,
    }
    const { client, saves } = harness(store, {})

    await client.stopBoard(belAir)
    await settled()

    expect(saves).toEqual([])
  })
})
