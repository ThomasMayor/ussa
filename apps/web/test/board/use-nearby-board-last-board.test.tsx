import { ApiErrorCode, BoardScreenState, type StoredBoard, TransportMode } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { clientStoreKey } from '../../src/platform/device-store.ts'
import { localClientStorage, seedLocalStore } from '../support/client-storage.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const second = 1000
const minute = 60_000
const accessToken = 'stored-access-token-0123456789abcdefghij'
const rider: PositionFix = { latitude: 46.20493, longitude: 6.14337, accuracyMeters: 9 }

const yesterdayEvening: StoredBoard = {
  generatedAt: new Date(now - 2 * minute).toISOString(),
  stops: [
    {
      id: 'ch:1:sloid:87057',
      name: 'Genève, gare Cornavin',
      latitude: 46.2097,
      longitude: 6.1424,
      modes: [TransportMode.Tram],
    },
  ],
  departures: [
    {
      stopId: 'ch:1:sloid:87057',
      lineId: 'ojp:91015:A',
      directionId: 'H',
      lineCode: '15',
      mode: TransportMode.Tram,
      destination: 'Nations',
      destinationId: 'ch:1:sloid:8592',
      timetabledAt: new Date(now + 6 * minute).toISOString(),
      cancelled: false,
      extraTrip: false,
      tripId: '2026-11-19|15',
      situationIds: [],
    },
  ],
  hiddenModes: [],
}

let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient
let storage = localClientStorage()

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function renderBoard() {
  return renderHook(() => useNearbyBoard({ apiClient: api, geolocation, storage, isDeviceOnline: () => true }), {
    wrapper,
  })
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

function storedText(): string {
  return window.localStorage.getItem(clientStoreKey) ?? ''
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  window.localStorage.clear()
  seedLocalStore({ accessToken, shownModes: [TransportMode.Tram] })
  storage = localClientStorage()
  api = fakeNearbyApi(nearbyBoardAt('Genève, Bel-Air', now))
  geolocation = fakeGeolocation()
  queryClient = new QueryClient()
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.useRealTimers()
})

describe('useNearbyBoard keeps the last board on the device (FR-024, T076)', () => {
  it('stores each board it receives, and keeps the rest of the store', async () => {
    renderBoard()
    await located(rider)
    const stored = storage.read()
    expect(stored.lastBoard?.generatedAt).toBe(new Date(now).toISOString())
    expect(stored.lastBoard?.stops.map(({ name }) => name)).toEqual(['Genève, Bel-Air'])
    expect(stored.accessToken).toBe(accessToken)
    expect(stored.shownModes).toEqual([TransportMode.Tram])
  })

  it('stores neither the position nor the distances that would give it back (constitution III, data-model ClientStore)', async () => {
    renderBoard()
    await located(rider)
    expect(storedText()).toContain('Genève, Bel-Air')
    expect(storedText()).not.toContain(String(rider.latitude))
    expect(storedText()).not.toContain(String(rider.longitude))
    expect(storedText()).not.toContain('distanceMeters')
    expect(storedText()).not.toContain('walkingDistanceMeters')
  })

  it('shows the last board at once on opening, while it locates', async () => {
    await storage.update((store) => ({ ...store, lastBoard: yesterdayEvening }))
    const { result } = renderBoard()
    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(result.current.board).toEqual(yesterdayEvening)
  })

  it('keeps showing the last board while the first board of the position loads, then the fresh one', async () => {
    await storage.update((store) => ({ ...store, lastBoard: yesterdayEvening }))
    api.hold()
    const { result } = renderBoard()
    await located(rider)
    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board).toEqual(yesterdayEvening)
    api.release()
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
  })

  it('shows the last board, offline, when the network is down at opening', async () => {
    await storage.update((store) => ({ ...store, lastBoard: yesterdayEvening }))
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    const { result } = renderBoard()
    await located(rider)
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board).toEqual(yesterdayEvening)
  })

  it('keeps the board of the session, with its distances, over the stored one when a refresh fails', async () => {
    await storage.update((store) => ({ ...store, lastBoard: yesterdayEvening }))
    const { result } = renderBoard()
    await located(rider)
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.ProviderUnavailable })
    await settle(60 * second)
    expect(result.current.screenState).toBe(BoardScreenState.ProviderUnavailable)
    expect(result.current.board?.stops[0]).toMatchObject({ name: 'Genève, Bel-Air', walkingDistanceMeters: 20 })
  })

  it('keeps the stored token after a refused token, to try it again at the next open (owner decision of 2026-11-20)', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.NotActivated, code: ApiErrorCode.Unauthorized })
    const { result } = renderBoard()
    await located(rider)
    expect(result.current.screenState).toBe(BoardScreenState.NotActivated)
    expect(storage.read().accessToken).toBe(accessToken)
  })
})

describe('useNearbyBoard marks an old board stale on time (FR-022, SC-005)', () => {
  it('turns Stale the moment the board is older than 2 min, between two clock ticks', async () => {
    api.hold()
    const { result } = renderBoard()
    await located(rider)
    api.release()
    await settle()
    api.hold()
    await settle(120 * second)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    await settle(1)
    expect(result.current.screenState).toBe(BoardScreenState.Stale)
  })
})

describe('useNearbyBoard moves the board on time (review cycle 9, FR-018)', () => {
  it('turns a departure into the departed mark the moment it leaves, not at the next 15 s tick', async () => {
    const board = nearbyBoardAt('Genève, Bel-Air', now)
    const leaving = board.departures.map((departure) => ({
      ...departure,
      timetabledAt: new Date(now + 20 * second).toISOString(),
    }))
    api.answer({ outcome: ApiOutcome.Ok, value: { ...board, departures: leaving } })
    const { result } = renderBoard()
    await located(rider)
    await settle(20 * second)
    expect(result.current.now).toBeLessThanOrEqual(now + 20 * second)
    await settle(1)
    expect(result.current.now).toBe(now + 20 * second + 1)
  })
})

describe('useNearbyBoard turns a departure too late on time (review cycle 9, AS-5.2)', () => {
  it('moves the board on the moment a departure can no longer be reached on foot', async () => {
    const { result } = renderBoard()
    await located(rider)
    const lastReachable = now + 4 * minute - 20 * 720
    await settle(lastReachable - now)
    expect(result.current.now).toBeLessThanOrEqual(lastReachable)
    await settle(1)
    expect(result.current.now).toBe(lastReachable + 1)
  })
})
