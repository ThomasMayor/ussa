import { BoardScreenState, type NearbyBoard, SearchRadius } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { localClientStorage } from '../support/client-storage.ts'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const countryside: PositionFix = { latitude: 46.4, longitude: 6.45, accuracyMeters: 12 }
const furtherOn: PositionFix = { latitude: 46.401, longitude: 6.45, accuracyMeters: 12 }
const noStop: NearbyBoard = { ...nearbyBoardAt('Genève, Bel-Air', now), stops: [], departures: [] }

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

function radii(): number[] {
  return api.requests.map(({ radiusMeters }) => radiusMeters)
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  api = fakeNearbyApi(noStop)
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

describe('useNearbyBoard widen (T100, FR-028, AS-8.1, AS-8.2)', () => {
  it('starts at 300 m and widens to 600 m, then 1,000 m, asking the board again each time', async () => {
    const { result } = renderBoard()
    await located(countryside)
    expect(result.current.screenState).toBe(BoardScreenState.NoStopNearby)
    expect(result.current.radius).toBe(SearchRadius.Nearby)

    await act(() => {
      result.current.widenRadius?.()
    })
    await settle()
    expect(result.current.radius).toBe(SearchRadius.Wider)
    await act(() => {
      result.current.widenRadius?.()
    })
    await settle()

    expect(result.current.radius).toBe(SearchRadius.Widest)
    expect(radii()).toEqual([SearchRadius.Nearby, SearchRadius.Wider, SearchRadius.Widest])
  })

  it('loads the wider radius, without claiming yet that it has no stop or offering the next step (review cycle 14)', async () => {
    const { result } = renderBoard()
    await located(countryside)
    api.hold()
    await act(() => {
      result.current.widenRadius?.()
    })
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    api.release()
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.NoStopNearby)
    expect(result.current.radius).toBe(SearchRadius.Wider)
  })

  it('keeps the shown board while a new position of the same radius is asked', async () => {
    api.answer({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', now) })
    const { result } = renderBoard()
    await located(countryside)
    api.hold()
    await settle(60_000)
    await act(() => {
      geolocation.watchFix(furtherOn)
    })
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Live)
  })

  it('cannot widen beyond 1,000 m', async () => {
    const { result } = renderBoard()
    await located(countryside)
    await act(() => {
      result.current.widenRadius?.()
    })
    await act(() => {
      result.current.widenRadius?.()
    })
    expect(result.current.widenRadius).toBeUndefined()
  })

  it('shows the board of the stops found in the wider radius (AS-8.2)', async () => {
    const { result } = renderBoard()
    await located(countryside)
    api.answer({ outcome: ApiOutcome.Ok, value: nearbyBoardAt('Genève, Bel-Air', now) })
    await act(() => {
      result.current.widenRadius?.()
    })
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Live)
  })

  it('keeps the widened radius for the next positions (owner decision, Phase 11)', async () => {
    const { result } = renderBoard()
    await located(countryside)
    await act(() => {
      result.current.widenRadius?.()
    })
    await settle(60_000)
    await act(() => {
      geolocation.watchFix(furtherOn)
    })
    await settle()
    expect(api.requests.at(-1)).toMatchObject({ latitude: furtherOn.latitude, radiusMeters: SearchRadius.Wider })
  })
})
