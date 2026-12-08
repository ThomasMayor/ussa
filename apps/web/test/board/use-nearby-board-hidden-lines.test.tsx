import {
  BoardScreenState,
  type HiddenLine,
  type KnownTransportMode,
  type NearbyBoard,
  type StoredBoard,
  TransportMode,
} from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { localClientStorage } from '../support/client-storage.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const minute = 60_000
const belAir: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }

const tram14: HiddenLine = { lineIds: ['ojp:tpg:14'], lineCode: '14', mode: TransportMode.Tram }
const bus2: HiddenLine = { lineIds: ['ojp:tpg:2'], lineCode: '2', mode: TransportMode.Bus }
const tram18: HiddenLine = { lineIds: ['ojp:tpg:18'], lineCode: '18', mode: TransportMode.Tram }
const laterTram12: HiddenLine = { lineIds: ['ojp:tpg:12'], lineCode: '12', mode: TransportMode.Tram }

function boardWithTram14Bus2AndALaterTram12(): NearbyBoard {
  const recorded = nearbyBoardAt('Genève, Bel-Air', now)
  const [stop] = recorded.stops
  const [first] = recorded.departures
  if (stop === undefined || first === undefined) {
    throw new Error('No recorded stop or departure')
  }

  const base = { ...first, stopId: stop.id, cancelled: false, extraTrip: false, situationIds: [] }
  const inMinutes = (minutes: number) => new Date(now + minutes * minute).toISOString()

  return {
    ...recorded,
    stops: [{ ...stop, modes: [TransportMode.Bus, TransportMode.Tram] }],
    departures: [
      {
        ...base,
        lineId: 'ojp:tpg:14',
        lineCode: '14',
        mode: TransportMode.Tram,
        tripId: 't14',
        timetabledAt: inMinutes(3),
      },
      {
        ...base,
        lineId: 'ojp:tpg:2',
        lineCode: '2',
        mode: TransportMode.Bus,
        tripId: 'b2',
        timetabledAt: inMinutes(5),
      },
      {
        ...base,
        lineId: 'ojp:tpg:12',
        lineCode: '12',
        mode: TransportMode.Tram,
        tripId: 't12',
        timetabledAt: inMinutes(90),
      },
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

function renderBoard(hiddenLines: readonly HiddenLine[], hiddenModes: readonly KnownTransportMode[] = []) {
  return renderHook(
    ({ lines }: { lines: readonly HiddenLine[] }) =>
      useNearbyBoard({
        apiClient: api,
        geolocation,
        storage,
        hiddenModes,
        hiddenLines: lines,
        isDeviceOnline: () => true,
      }),
    { wrapper, initialProps: { lines: hiddenLines } },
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
  api = fakeNearbyApi(boardWithTram14Bus2AndALaterTram12())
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

describe('useNearbyBoard hidden lines (T095, FR-023, AS-6.1, AS-6.4)', () => {
  it('shows the answered board without the departures of hidden lines, and keeps its stops', async () => {
    const { result } = renderBoard([tram14])
    await located(belAir)

    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.board?.departures.map(({ lineCode }) => lineCode)).toEqual(['2', '12'])
    expect(result.current.board?.stops.map(({ name }) => name)).toEqual(['Genève, Bel-Air'])
  })

  it('hides a line at once, without asking the board again', async () => {
    const { result, rerender } = renderBoard([])
    await located(belAir)
    const requests = api.requests.length
    rerender({ lines: [tram14] })
    await settle()

    expect(result.current.board?.departures.map(({ lineCode }) => lineCode)).toEqual(['2', '12'])
    expect(api.requests).toHaveLength(requests)
  })

  it('names the hidden lines that remove departures in the hour from this board, and only them', async () => {
    const { result } = renderBoard([tram14, tram18, laterTram12])
    await located(belAir)

    expect(result.current.hiddenLinesHere).toEqual([tram14])
  })

  it('filters the lines after the modes, and names no hidden line whose departures are all of a hidden mode', async () => {
    const { result } = renderBoard([tram14, bus2], [TransportMode.Tram])

    expect(result.current.board).toBeUndefined()

    await located(belAir)

    expect(result.current.board?.departures.map(({ lineCode }) => lineCode)).toEqual([])
    expect(result.current.hiddenLinesHere).toEqual([bus2])
  })

  it('is EmptyBoard, with the hidden lines here, when every departure in the hour is of a hidden line', async () => {
    const { result } = renderBoard([tram14, bus2])
    await located(belAir)

    expect(result.current.screenState).toBe(BoardScreenState.EmptyBoard)
    expect(result.current.hiddenLinesHere).toEqual([tram14, bus2])
    expect(result.current.stopsOnlyHidden).toEqual([result.current.board?.stops[0]?.id])
  })

  it('stores the whole answer, so a line shown again comes back without a request', async () => {
    const { result, rerender } = renderBoard([tram14])
    await located(belAir)

    expect(storage.read().lastBoard?.departures.map(({ lineCode }) => lineCode)).toEqual(['14', '2', '12'])

    const requests = api.requests.length
    rerender({ lines: [] })
    await settle()

    expect(result.current.board?.departures.map(({ lineCode }) => lineCode)).toEqual(['14', '2', '12'])
    expect(api.requests).toHaveLength(requests)
  })

  it('filters the kept board shown offline in the same way', async () => {
    const kept: StoredBoard = {
      ...boardWithTram14Bus2AndALaterTram12(),
      generatedAt: new Date(now - 5 * minute).toISOString(),
    }
    await storage.update((store) => ({ ...store, lastBoard: kept }))
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    const { result } = renderBoard([tram14])
    await located(belAir)

    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board?.departures.map(({ lineCode }) => lineCode)).toEqual(['2', '12'])
    expect(result.current.hiddenLinesHere).toEqual([tram14])
  })
})
