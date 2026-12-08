import { BoardScreenState, type KnownTransportMode, type NearbyBoard, TransportMode } from '@nearby-departures/core'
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
const belAir: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }

function boardWithBusesTramsAndAPier(): NearbyBoard {
  const recorded = nearbyBoardAt('Genève, Bel-Air', now)
  const [stop] = recorded.stops
  const [tram] = recorded.departures
  if (stop === undefined || tram === undefined) {
    throw new Error('No recorded stop or departure')
  }

  const pier = { ...stop, id: 'ch:1:sloid:30699', name: 'Genève-Molard (lac)', modes: [TransportMode.Boat] }
  return {
    ...recorded,
    stops: [{ ...stop, modes: [TransportMode.Bus, TransportMode.Tram] }, pier],
    departures: [
      tram,
      { ...tram, lineId: 'ojp:92002:Q', lineCode: '2', mode: TransportMode.Bus, tripId: 'bus-2' },
      { ...tram, stopId: pier.id, lineId: 'ojp:CGN', lineCode: 'BAT', mode: TransportMode.Boat, tripId: 'boat' },
    ],
  }
}

let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient
let storage = localClientStorage()

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function renderBoard(hiddenModes: readonly KnownTransportMode[]) {
  return renderHook(
    ({ hidden }: { hidden: readonly KnownTransportMode[] }) =>
      useNearbyBoard({ apiClient: api, geolocation, storage, hiddenModes: hidden, isDeviceOnline: () => true }),
    { wrapper, initialProps: { hidden: hiddenModes } },
  )
}

async function settle(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
}

async function located(fix: PositionFix): Promise<void> {
  await act(() => {
    geolocation.cachedFix(fix)
  })
  await settle()
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  api = fakeNearbyApi(boardWithBusesTramsAndAPier())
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

describe('useNearbyBoard hidden modes (T097, FR-014, FR-014b, AS-9.1)', () => {
  it('asks the board without the hidden modes', async () => {
    renderBoard([TransportMode.Boat])
    await located(belAir)
    expect(api.requests.map(({ hiddenModes }) => hiddenModes)).toEqual([[TransportMode.Boat]])
  })

  it('shows the board without the departures of hidden modes, and without the stops served only by them', async () => {
    const { result } = renderBoard([TransportMode.Boat, TransportMode.Tram])
    await located(belAir)
    expect(result.current.board?.departures.map(({ mode }) => mode)).toEqual([TransportMode.Bus])
    expect(result.current.board?.stops.map(({ name }) => name)).toEqual(['Genève, Bel-Air'])
  })

  it('hides a mode at once when it is turned off, and asks the board again without it', async () => {
    const { result, rerender } = renderBoard([])
    await located(belAir)
    api.hold()
    rerender({ hidden: [TransportMode.Boat] })
    expect(result.current.board?.departures.map(({ mode }) => mode)).toEqual([TransportMode.Tram, TransportMode.Bus])
    expect(result.current.board?.stops).toHaveLength(1)
    await settle()
    expect(api.requests.map(({ hiddenModes }) => hiddenModes)).toEqual([[], [TransportMode.Boat]])
  })

  it('is NoStopNearby when every nearby stop is served only by hidden modes', async () => {
    const { result } = renderBoard([TransportMode.Bus, TransportMode.Tram, TransportMode.Train, TransportMode.Boat])
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.NoStopNearby)
  })
})

describe('useNearbyBoard refused, then asked with other modes (006 Review E M5)', () => {
  it('loads, and never shows the refusal of the former answer again', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.NotActivated })
    const { result, rerender } = renderBoard([])
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.NotActivated)
    api.hold()

    rerender({ hidden: [TransportMode.Boat] })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Loading)
  })
})
