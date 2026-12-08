import { BoardScreenState } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { localClientStorage } from '../support/client-storage.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const belAir: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }
const permissionDenied = 1
const positionUnavailable = 2
const timeout = 3

let visibility: DocumentVisibilityState
let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient
let isOnScreen: boolean

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

async function settle(milliseconds = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

async function openedAtBelAir() {
  const storage = localClientStorage()
  const board = renderHook(
    () =>
      useNearbyBoard({
        apiClient: api,
        geolocation,
        storage,
        active: isOnScreen,
        locates: isOnScreen,
        isDeviceOnline: () => true,
      }),
    { wrapper },
  )
  await act(() => {
    geolocation.cachedFix(belAir)
  })
  await settle()
  expect(board.result.current.screenState).toBe(BoardScreenState.Live)

  return board
}

type RenderedBoard = Awaited<ReturnType<typeof openedAtBelAir>>

async function showTheScreen(board: RenderedBoard, isShown: boolean): Promise<void> {
  isOnScreen = isShown
  board.rerender()
  await settle()
}

async function showThePage(next: DocumentVisibilityState): Promise<void> {
  visibility = next
  await act(() => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
  await settle()
}

async function refuse(answer: 'cachedError' | 'watchError', code: number): Promise<void> {
  await act(() => {
    geolocation[answer](code)
  })
  await settle()
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  visibility = 'visible'
  isOnScreen = true
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  api = fakeNearbyApi(nearbyBoardAt('Genève, Bel-Air', now))
  window.localStorage.clear()
  geolocation = fakeGeolocation()
  queryClient = new QueryClient()
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(document, 'visibilityState')
  vi.useRealTimers()
})

const absences = [
  {
    name: 'another screen',
    leaveAndComeBack: async (board: RenderedBoard) => {
      await showTheScreen(board, false)
      await settle(30_000)
      await showTheScreen(board, true)
    },
  },
  {
    name: 'the background',
    leaveAndComeBack: async () => {
      await showThePage('hidden')
      await settle(30_000)
      await showThePage('visible')
    },
  },
  { name: 'nowhere, in the middle of the session', leaveAndComeBack: () => settle(30_000) },
]

describe('useNearbyBoard, the request that waits for the return when the position is refused', () => {
  it('never leaves around the former point, even before the screen is drawn again', async () => {
    const board = await openedAtBelAir()
    await showTheScreen(board, false)
    await settle(61_000)
    await showTheScreen(board, true)
    const asked = api.requests.length
    geolocation.watchError(permissionDenied)
    await Promise.resolve()
    await Promise.resolve()
    await settle(3000)

    expect(api.requests).toHaveLength(asked)
    expect(board.result.current.screenState).toBe(BoardScreenState.LocationDenied)
  })
})

describe('useNearbyBoard, a refused position asked for again by the rider (owner, 2026-12-08)', () => {
  it('asks the phone once for a tap, and shows the board again when it accepts', async () => {
    const board = await openedAtBelAir()
    await refuse('watchError', permissionDenied)
    const locate = vi.spyOn(geolocation, 'getCurrentPosition')
    await act(() => {
      board.result.current.retryPosition?.()
    })
    await settle()
    expect(locate).toHaveBeenCalledTimes(1)
    expect(board.result.current.screenState).toBe(BoardScreenState.Locating)

    await act(() => {
      geolocation.cachedFix(belAir)
    })
    await settle()
    expect(board.result.current.screenState).toBe(BoardScreenState.Live)
  })

  it('shows the same card again when the phone still refuses, without asking by itself', async () => {
    const board = await openedAtBelAir()
    await refuse('watchError', permissionDenied)
    await act(() => {
      board.result.current.retryPosition?.()
    })
    await settle()
    const locate = vi.spyOn(geolocation, 'getCurrentPosition')
    await refuse('cachedError', permissionDenied)
    await settle(60_000)

    expect(board.result.current.screenState).toBe(BoardScreenState.LocationDenied)
    expect(locate).not.toHaveBeenCalled()
  })
})

describe.each(absences)(
  'useNearbyBoard, the position refused back from $name (006 US8 AS-3)',
  ({ leaveAndComeBack }) => {
    it.each(['cachedError', 'watchError'] as const)(
      'says so, and asks nothing around the former point (%s)',
      async (answer) => {
        const board = await openedAtBelAir()
        await leaveAndComeBack(board)
        const asked = api.requests.length
        await refuse(answer, permissionDenied)

        expect(board.result.current).toMatchObject({
          screenState: BoardScreenState.LocationDenied,
          fix: undefined,
          continuity: undefined,
          awaitsNewPosition: false,
        })
        await settle(5 * 60_000)
        expect(api.requests).toHaveLength(asked)
      },
    )

    it.each([positionUnavailable, timeout])('keeps the board through a passing failure (code %i)', async (code) => {
      const board = await openedAtBelAir()
      await leaveAndComeBack(board)
      await refuse('watchError', code)
      await settle(3000)

      expect(board.result.current).toMatchObject({ screenState: BoardScreenState.Live, fix: belAir })
    })
  },
)
