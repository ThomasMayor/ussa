import {
  BoardScreenState,
  type GeoPoint,
  maximumNearbyStops,
  type NearbyBoard,
  Reach,
  SearchRadius,
} from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'
import { NearbyOriginKind, riderOrigin } from '../../src/favourites/favourite-answers.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { localClientStorage } from '../support/client-storage.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const belAir: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }
const plainpalais: GeoPoint = { latitude: 46.19812, longitude: 6.14098 }
const rive: GeoPoint = { latitude: 46.20172, longitude: 6.15305 }
const riderBoard = nearbyBoardAt('Genève, Bel-Air', now)
const placeBoard = nearbyBoardAt('Genève, Plainpalais', now)

let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient
let storage = localClientStorage()

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

let placeInUse: boolean

function renderBoard(place?: GeoPoint) {
  return renderHook(
    (props: { place: GeoPoint | undefined }) =>
      useNearbyBoard({
        apiClient: api,
        geolocation,
        storage,
        place: props.place,
        isPlaceInUse: () => placeInUse,
        isDeviceOnline: () => true,
      }),
    { wrapper, initialProps: { place } },
  )
}

async function settle(milliseconds = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

async function located(fix: PositionFix): Promise<void> {
  await act(() => {
    geolocation.cachedFix(fix)
  })
  await settle()
}

function answer(board: NearbyBoard): void {
  api.answer({ outcome: ApiOutcome.Ok, value: board })
}

beforeEach(() => {
  placeInUse = true
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  api = fakeNearbyApi(riderBoard)
  window.localStorage.clear()
  storage = localClientStorage()
  geolocation = fakeGeolocation()
  queryClient = new QueryClient()
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.useRealTimers()
})

describe('the nearby board around a place (T065, FR-010, FR-010a, FR-010b, AS-2.1, AS-2.3, AS-2.6, rule 1)', () => {
  it('asks for the departures around the place: its point, the usual radius, and nothing that names it', async () => {
    answer(placeBoard)
    const { result } = renderBoard(plainpalais)
    await settle()

    expect(api.requests).toEqual([
      {
        latitude: plainpalais.latitude,
        longitude: plainpalais.longitude,
        radiusMeters: SearchRadius.Nearby,
        maxStops: maximumNearbyStops,
        hiddenModes: [],
      },
    ])
    expect(api.origins).toEqual([{ kind: NearbyOriginKind.UnsavedPlace }])
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Plainpalais')
  })

  it('never looks for the position of the rider while a place is in use (AS-2.6)', async () => {
    const locating = vi.spyOn(geolocation, 'getCurrentPosition')
    const watching = vi.spyOn(geolocation, 'watchPosition')
    const { result } = renderBoard(plainpalais)
    await settle(120_000)

    expect(locating).not.toHaveBeenCalled()
    expect(watching).not.toHaveBeenCalled()
    expect(result.current.fix).toBeUndefined()
  })

  it('judges no departure from the place, and judges them from the rider (FR-010)', async () => {
    const { result, rerender } = renderBoard()
    await located(belAir)
    expect(result.current.reach).toBe(Reach.FromRider)
    expect(api.origins).toEqual([riderOrigin])

    rerender({ place: plainpalais })
    await settle()
    expect(result.current.reach).toBe(Reach.NotJudged)
  })

  it('stops looking for the position when a place is taken, and forgets the fix it had', async () => {
    const { result, rerender } = renderBoard()
    await located(belAir)
    expect(result.current.fix).toEqual({ ...belAir, observedAt: Date.now() })
    expect(geolocation.cleared).toEqual([])

    rerender({ place: plainpalais })
    await settle()

    expect(geolocation.cleared).toHaveLength(1)
    expect(result.current.fix).toBeUndefined()
    expect(api.requests.at(-1)).toMatchObject(plainpalais)
  })

  it('looks for the position again when the place is dropped, as at an open (AS-2.3)', async () => {
    const watching = vi.spyOn(geolocation, 'watchPosition')
    const { result, rerender } = renderBoard()
    await located(belAir)
    rerender({ place: plainpalais })
    await settle()
    const asked = api.requests.length

    rerender({ place: undefined })
    await settle()
    expect(watching).toHaveBeenCalledTimes(2)
    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(api.requests).toHaveLength(asked)

    await located({ ...belAir, latitude: 46.2051 })
    expect(api.requests.at(-1)).toMatchObject({ latitude: 46.2051, longitude: belAir.longitude })
    expect(api.origins.at(-1)).toEqual(riderOrigin)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
  })

  it('never writes the answer around a place as the kept nearby board (FR-010b)', async () => {
    const { rerender } = renderBoard()
    await located(belAir)
    expect(storage.read().lastBoard?.stops[0]?.name).toBe('Genève, Bel-Air')

    answer(placeBoard)
    rerender({ place: plainpalais })
    await settle()

    expect(storage.read().lastBoard?.stops[0]?.name).toBe('Genève, Bel-Air')
  })

  it('starts at the usual radius around the rider again after a place, though the rider had widened before', async () => {
    const { result, rerender } = renderBoard()
    await located(belAir)
    await act(() => {
      result.current.widenRadius?.()
    })
    await settle()
    expect(result.current.radius).toBe(SearchRadius.Wider)

    rerender({ place: plainpalais })
    await settle()
    expect(result.current.radius).toBe(SearchRadius.Nearby)

    rerender({ place: undefined })
    await settle()
    await located(belAir)
    expect(result.current.radius).toBe(SearchRadius.Nearby)
    expect(api.requests.at(-1)).toMatchObject({ radiusMeters: SearchRadius.Nearby })
  })

  it('asks nothing more for a place that has just been dropped, when the app comes back to the front', async () => {
    renderBoard(plainpalais)
    await settle()
    const asked = api.requests.length

    placeInUse = false
    await act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    await settle()
    expect(api.requests).toHaveLength(asked)

    placeInUse = true
    await act(() => {
      window.dispatchEvent(new Event('visibilitychange'))
    })
    await settle()
    expect(api.requests.length).toBeGreaterThan(asked)
  })

  it('widens around the place, and starts at the usual radius again for another origin', async () => {
    const { result, rerender } = renderBoard(plainpalais)
    await settle()

    await act(() => {
      result.current.widenRadius?.()
    })
    await settle()
    expect(api.requests.at(-1)).toMatchObject({ ...plainpalais, radiusMeters: SearchRadius.Wider })
    expect(result.current.radius).toBe(SearchRadius.Wider)

    rerender({ place: rive })
    await settle()
    expect(api.requests.at(-1)).toMatchObject({ ...rive, radiusMeters: SearchRadius.Nearby })
    expect(result.current.radius).toBe(SearchRadius.Nearby)
  })
})

describe('a board never shows the rows of another origin (FR-010, rule 1)', () => {
  it('shows no row of the rider while the board of a newly chosen place loads', async () => {
    const { result, rerender } = renderBoard()
    await located(belAir)
    expect(result.current.board).toBeDefined()

    api.hold()
    rerender({ place: plainpalais })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board).toBeUndefined()

    answer(placeBoard)
    api.release()
    await settle()
    expect(result.current.board).toBeDefined()
  })

  it('shows no row of the rider, kept or stored, when the board of the place fails', async () => {
    const { result, rerender } = renderBoard()
    await located(belAir)
    expect(storage.read().lastBoard).toBeDefined()

    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError })
    rerender({ place: plainpalais })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.ServerError)
    expect(result.current.board).toBeUndefined()
  })

  it('never shows the nearby board kept from the last visit under a place, while its board loads or fails', async () => {
    await storage.update((store) => ({ ...store, lastBoard: riderBoard }))
    api.hold()
    const loading = renderBoard(plainpalais)
    await settle()
    expect(loading.result.current.screenState).toBe(BoardScreenState.Loading)
    expect(loading.result.current.board).toBeUndefined()
    loading.unmount()

    queryClient.clear()
    api.release()
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    const failing = renderBoard(plainpalais)
    await settle()
    expect(failing.result.current.screenState).toBe(BoardScreenState.Offline)
    expect(failing.result.current.board).toBeUndefined()
  })

  it('shows the last board of the rider while they are looked for again, even when nothing was stored at the start', async () => {
    const { result, rerender } = renderBoard()
    await located(belAir)
    answer(placeBoard)
    rerender({ place: plainpalais })
    await settle()

    rerender({ place: undefined })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
  })

  it('shows that kept board again while the rider is looked for, once back from the place', async () => {
    await storage.update((store) => ({ ...store, lastBoard: riderBoard }))
    const { result, rerender } = renderBoard(plainpalais)
    await settle()

    rerender({ place: undefined })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
  })

  it('keeps the rows of the place itself when a later answer around it fails', async () => {
    answer(placeBoard)
    const { result } = renderBoard(plainpalais)
    await settle()

    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError })
    await settle(60_000)

    expect(result.current.screenState).toBe(BoardScreenState.ServerError)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Plainpalais')
  })

  it('shows no row of one place while the board of another place loads', async () => {
    answer(placeBoard)
    const { result, rerender } = renderBoard(plainpalais)
    await settle()
    expect(result.current.board).toBeDefined()

    api.hold()
    rerender({ place: rive })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board).toBeUndefined()
  })

  it('shows no row of the place once the rider is back to their position', async () => {
    answer(placeBoard)
    const { result, rerender } = renderBoard(plainpalais)
    await settle()

    rerender({ place: undefined })
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(result.current.board).toBeUndefined()

    api.hold()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board?.stops[0]?.name).not.toBe('Genève, Plainpalais')
  })

  it('moves the clock of the board when a departure becomes too late for the rider, and not around a place', async () => {
    const lastReachable = now + 4 * 60_000 - 20 * 720
    const rider = renderBoard()
    await located(belAir)
    await settle(lastReachable - now)
    await settle(1)
    expect(rider.result.current.now).toBe(lastReachable + 1)
    rider.unmount()

    vi.setSystemTime(now)
    queryClient.clear()
    const around = renderBoard(plainpalais)
    await settle()
    await settle(lastReachable - now)
    await settle(1)
    expect(around.result.current.now).toBeLessThanOrEqual(lastReachable)
  })

  it('still keeps the last answer while the rider only moves, as 001 does', async () => {
    const { result } = renderBoard()
    await located(belAir)

    api.hold()
    await act(() => {
      geolocation.watchFix({ ...belAir, latitude: 46.2147 })
    })
    await settle(60_000)

    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
  })
})
