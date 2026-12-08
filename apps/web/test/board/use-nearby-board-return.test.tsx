import { BoardScreenState, type GeoPoint, type KnownTransportMode, TransportMode } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'
import { PositionContinuity, type PositionFix } from '../../src/position/position-source.ts'
import { localClientStorage } from '../support/client-storage.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const belAir: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }
const closeToBelAir: PositionFix = { ...belAir, latitude: 46.2049 }
const cornavin: PositionFix = { latitude: 46.2072, longitude: 6.1427, accuracyMeters: 12 }
const plainpalais: GeoPoint = { latitude: 46.1977, longitude: 6.1403 }

enum Absence {
  OtherScreen = 'another screen',
  HiddenPage = 'the background',
}

let visibility: DocumentVisibilityState
let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient
let storage = localClientStorage()
let isOnScreen: boolean
let isOnTheSearch: boolean
let place: GeoPoint | undefined
let hiddenModes: KnownTransportMode[]

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function renderBoard() {
  return renderHook(
    () =>
      useNearbyBoard({
        apiClient: api,
        geolocation,
        storage,
        active: isOnScreen,
        locates: isOnScreen || isOnTheSearch,
        place,
        hiddenModes,
        isDeviceOnline: () => true,
      }),
    { wrapper },
  )
}

type RenderedBoard = ReturnType<typeof renderBoard>

async function settle(milliseconds = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

async function watched(fix: PositionFix): Promise<void> {
  await act(() => {
    geolocation.watchFix(fix)
  })
  await settle()
}

async function showThePage(next: DocumentVisibilityState): Promise<void> {
  visibility = next
  await act(() => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
  await settle()
}

async function showTheScreen(board: RenderedBoard, isShown: boolean): Promise<void> {
  isOnScreen = isShown
  board.rerender()
  await settle()
}

async function leave(board: RenderedBoard, absence: Absence): Promise<void> {
  await (absence === Absence.OtherScreen ? showTheScreen(board, false) : showThePage('hidden'))
}

async function comeBack(board: RenderedBoard, absence: Absence): Promise<void> {
  await (absence === Absence.OtherScreen ? showTheScreen(board, true) : showThePage('visible'))
}

async function openedAtBelAir(): Promise<RenderedBoard> {
  const board = renderBoard()
  await act(() => {
    geolocation.cachedFix(belAir)
  })
  await settle()
  expect(api.requests).toHaveLength(1)

  return board
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  visibility = 'visible'
  isOnScreen = true
  isOnTheSearch = false
  place = undefined
  hiddenModes = []
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  api = fakeNearbyApi(nearbyBoardAt('Genève, Bel-Air', now))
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

describe.each([Absence.OtherScreen, Absence.HiddenPage])(
  'useNearbyBoard on the return from %s (006 FR-031, data-model Position source)',
  (absence) => {
    it('looks for no position meanwhile, and looks again on the return', async () => {
      const board = await openedAtBelAir()
      const watch = vi.spyOn(geolocation, 'watchPosition')
      await leave(board, absence)
      expect(geolocation.cleared).toHaveLength(1)

      await settle(30_000)
      expect(watch).not.toHaveBeenCalled()

      await comeBack(board, absence)
      expect(watch).toHaveBeenCalledTimes(1)
    })

    it('asks once, at the new point, after a move of more than 50 m', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      await settle(800)
      expect(api.requests).toHaveLength(1)

      await watched(cornavin)
      await settle(5000)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    })

    it('asks once, at the last known point, when the rider had moved before and no newer position comes (D79)', async () => {
      const board = await openedAtBelAir()
      await watched(closeToBelAir)
      await settle(1000)
      await watched(cornavin)
      expect(api.requests).toHaveLength(1)

      await leave(board, absence)
      await comeBack(board, absence)
      await settle(1999)
      expect(api.requests).toHaveLength(1)

      await settle(1)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])

      await settle(57_000)
      expect(api.requests).toHaveLength(2)
    })

    it('asks nothing at the former point, even before the screen is drawn with the new one', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(1000)
      await comeBack(board, absence)
      geolocation.watchFix(cornavin)
      for (let turn = 0; turn < 50; turn += 1) {
        await Promise.resolve()
      }

      expect(api.requests).toHaveLength(1)

      await settle(5000)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    })

    it('asks once after several short absences', async () => {
      const board = await openedAtBelAir()
      for (let absenceNumber = 0; absenceNumber < 3; absenceNumber += 1) {
        await leave(board, absence)
        await settle(200)
        await comeBack(board, absence)
        await settle(200)
      }

      await watched(closeToBelAir)
      await settle(5000)
      expect(api.requests).toHaveLength(2)
    })

    it.each([
      ['had not moved', closeToBelAir],
      ['had moved', { ...belAir, latitude: 46.2059 }],
    ])('asks once, at the real point, when the phone first gives an older position that %s', async (_case, older) => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      const whileAway = Date.now() + 5000
      await settle(300_000)
      await comeBack(board, absence)
      await act(() => {
        geolocation.cachedFix(older, whileAway)
      })
      await settle(1000)
      expect(api.requests).toHaveLength(1)

      await watched(cornavin)
      await settle(5000)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    })

    it('asks once, at the older position the phone gives, when no other comes in 2 seconds', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      const whileAway = Date.now() + 5000
      await settle(300_000)
      await comeBack(board, absence)
      await act(() => {
        geolocation.cachedFix(cornavin, whileAway)
      })
      await settle(5000)

      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    })

    it('asks once, at the same point, after a smaller move', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      await watched(closeToBelAir)
      await settle(5000)

      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, belAir.latitude])
    })

    it('shows the board it holds while it waits, and asks after 2 seconds without a position', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      expect(board.result.current.screenState).toBe(BoardScreenState.Live)
      expect(board.result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')

      await settle(1999)
      expect(api.requests).toHaveLength(1)

      await settle(1)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, belAir.latitude])
    })

    it('asks nothing when the rider leaves again during the wait', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await comeBack(board, absence)
      await settle(500)
      await leave(board, absence)
      await settle(10_000)

      expect(api.requests).toHaveLength(1)
    })

    it('asks once, at the new point, when the rider refreshes by hand during the wait', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      await settle(500)
      await act(() => {
        board.result.current.refresh()
      })
      await settle(500)
      expect(api.requests).toHaveLength(1)

      await watched(cornavin)
      await settle(5000)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    })

    it('asks once, without the mode hidden during the wait', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      await settle(500)
      hiddenModes = [TransportMode.Train]
      board.rerender()
      await settle(5000)

      expect(api.requests.map((request) => request.hiddenModes)).toEqual([[], [TransportMode.Train]])
    })

    it('asks at once for the place chosen during the wait, and nothing around the rider', async () => {
      const board = await openedAtBelAir()
      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      await settle(500)
      place = plainpalais
      board.rerender()
      await settle()
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, plainpalais.latitude])

      await settle(5000)
      expect(api.requests).toHaveLength(2)
    })

    it('asks once, at the new point, when a move made before the absence was due meanwhile', async () => {
      const board = await openedAtBelAir()
      await settle(1000)
      await watched(closeToBelAir)
      await settle(1000)
      await watched({ ...belAir, latitude: 46.2059 })
      expect(api.requests).toHaveLength(1)

      await leave(board, absence)
      await settle(300_000)
      await comeBack(board, absence)
      await settle(500)
      expect(api.requests).toHaveLength(1)

      await watched(cornavin)
      await settle(5000)
      expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    })

    it('says that the position is from before the absence until the first new one, and counts that return once', async () => {
      const board = await openedAtBelAir()
      expect(board.result.current).toMatchObject({ awaitsNewPosition: false, positionTurn: 0 })

      await leave(board, absence)
      await settle(30_000)
      await comeBack(board, absence)
      await settle(5000)
      expect(board.result.current).toMatchObject({ fix: belAir, awaitsNewPosition: true, positionTurn: 0 })

      await watched(cornavin)
      expect(board.result.current).toMatchObject({ fix: cornavin, awaitsNewPosition: false, positionTurn: 1 })

      await settle(1000)
      await watched(belAir)
      await settle(60_000)
      expect(board.result.current).toMatchObject({ awaitsNewPosition: false, positionTurn: 1 })
    })

    it('asks the position no more after a refusal', async () => {
      const board = await openedAtBelAir()
      await act(() => {
        geolocation.watchError(1)
      })
      await settle()
      const locate = vi.spyOn(geolocation, 'getCurrentPosition')
      await leave(board, absence)
      await comeBack(board, absence)

      expect(locate).not.toHaveBeenCalled()
    })
  },
)

describe('useNearbyBoard opened in the background (006 FR-031)', () => {
  it('looks for the position only once the page is shown', async () => {
    visibility = 'hidden'
    renderBoard()
    await settle()
    expect(geolocation.currentOptions).toBeUndefined()

    await showThePage('visible')
    expect(geolocation.currentOptions).toBeDefined()
  })

  it('keeps an answer that arrives while the page is hidden', async () => {
    const board = renderBoard()
    api.hold()
    await act(() => {
      geolocation.cachedFix(belAir)
    })
    await settle()
    await showThePage('hidden')
    api.release()
    await settle()

    expect(board.result.current.screenState).toBe(BoardScreenState.Live)
  })
})

describe('useNearbyBoard on a return that goes through the search (Review of D79, I1)', () => {
  it('asks nothing on the search, then once on the board, at the last known point', async () => {
    const board = await openedAtBelAir()
    await watched(closeToBelAir)
    await settle(1000)
    await watched(cornavin)
    await showTheScreen(board, false)
    isOnTheSearch = true
    await showTheScreen(board, false)
    await settle(5000)
    expect(api.requests).toHaveLength(1)

    isOnTheSearch = false
    await showTheScreen(board, true)
    await settle(5000)
    expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])

    await settle(50_000)
    expect(api.requests).toHaveLength(2)
  })
})

describe('useNearbyBoard hidden and shown again while a request is still running (Review of D79)', () => {
  it('asks once more, at the last known point, when the 2 s end, and not again at the old minute', async () => {
    api.hold()
    renderBoard()
    await act(() => {
      geolocation.cachedFix(belAir)
    })
    await watched(closeToBelAir)
    await settle(1000)
    await watched(cornavin)
    await showThePage('hidden')
    await showThePage('visible')
    await settle(1999)
    expect(api.requests).toHaveLength(1)

    await settle(1)
    expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])

    await act(() => {
      api.release()
    })
    await settle(57_000)
    expect(api.requests).toHaveLength(2)
  })
})

describe('useNearbyBoard back from the search, the watch still running (001 FR-002, docs/debt.md D80)', () => {
  async function backFromTheSearchAfter(fix: PositionFix): Promise<RenderedBoard> {
    const board = await openedAtBelAir()
    await settle(1000)
    await watched(belAir)
    isOnTheSearch = true
    await showTheScreen(board, false)
    await settle(10_000)
    await watched(fix)
    expect(api.requests).toHaveLength(1)
    isOnTheSearch = false
    await showTheScreen(board, true)

    return board
  }

  it('asks once, at the last known point, when it is more than 50 m away, and not again when the minute is over', async () => {
    const board = await backFromTheSearchAfter(cornavin)
    expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    expect(board.result.current.screenState).toBe(BoardScreenState.Live)

    await settle(55_000)
    expect(api.requests).toHaveLength(2)
  })

  it('asks once at the former point when the rider has not moved by 50 m', async () => {
    await backFromTheSearchAfter(closeToBelAir)
    expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, belAir.latitude])
  })
})

describe('useNearbyBoard says whether its position is the current one (006 FR-024)', () => {
  it('says the last known one after an error and after its source stopped, and the current one again', async () => {
    const board = await openedAtBelAir()
    expect(board.result.current.continuity).toBe(PositionContinuity.Current)

    await act(() => {
      geolocation.watchError(2)
    })
    expect(board.result.current.continuity).toBe(PositionContinuity.LastKnown)

    await settle(1000)
    await watched(closeToBelAir)
    expect(board.result.current.continuity).toBe(PositionContinuity.Current)

    await act(() => {
      board.result.current.retryPosition?.()
    })
    await settle()
    expect(board.result.current).toMatchObject({ fix: closeToBelAir, continuity: PositionContinuity.LastKnown })
  })

  it('says nothing around a place', async () => {
    const board = await openedAtBelAir()
    place = plainpalais
    board.rerender()
    await settle()

    expect(board.result.current.continuity).toBeUndefined()
  })
})
