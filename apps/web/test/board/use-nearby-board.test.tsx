import { ApiErrorCode, BoardScreenState, type NearbyBoard, SearchRadius } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, ApiOutcome } from '../../src/api/api-client.ts'
import type { PositionFix } from '../../src/position/position-source.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { localClientStorage } from '../support/client-storage.ts'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const refreshInterval = 60_000
const belAir: PositionFix = { latitude: 46.2047, longitude: 6.143, accuracyMeters: 12 }
const cornavin: PositionFix = { latitude: 46.2072, longitude: 6.1427, accuracyMeters: 12 }

function boardAt(stopName: string): NearbyBoard {
  return nearbyBoardAt(stopName, now)
}

let visibility: DocumentVisibilityState
let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient
let deviceOnline: boolean
let storage = localClientStorage()

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function renderBoard() {
  return renderHook(
    () => useNearbyBoard({ apiClient: api, geolocation, storage, isDeviceOnline: () => deviceOnline }),
    { wrapper },
  )
}

function renderBoardWithoutGeolocation() {
  return renderHook(() => useNearbyBoard({ apiClient: api, geolocation: undefined, storage }), { wrapper })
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

function setVisibility(next: DocumentVisibilityState): void {
  visibility = next
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  visibility = 'visible'
  deviceOnline = true
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  api = fakeNearbyApi(boardAt('Genève, Bel-Air'))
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

describe('useNearbyBoard position and states (FR-001, data-model state transitions)', () => {
  it('is Locating before the first fix, and asks nothing', () => {
    const { result } = renderBoard()
    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(api.requests).toEqual([])
  })

  it('asks the board of the first fix: 300 m, 6 stops, no mode hidden', async () => {
    renderBoard()
    await located(belAir)
    expect(api.requests).toEqual([
      {
        latitude: belAir.latitude,
        longitude: belAir.longitude,
        radiusMeters: SearchRadius.Nearby,
        maxStops: 6,
        hiddenModes: [],
      },
    ])
  })

  it('is Loading while the first board is on its way, then Live with the board', async () => {
    api.hold()
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board).toBeUndefined()

    api.release()
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
  })

  it('gives the latest fix, for the accuracy notice', async () => {
    const { result } = renderBoard()
    await located({ ...belAir, accuracyMeters: 180 })
    expect(result.current.fix).toEqual({ ...belAir, accuracyMeters: 180, observedAt: Date.now() })
  })

  it('asks the board of a new query position, keeping the previous board while it loads', async () => {
    const { result } = renderBoard()
    await located(belAir)
    api.answer({ outcome: ApiOutcome.Ok, value: boardAt('Genève, gare Cornavin') })
    api.hold()
    await act(async () => {
      geolocation.watchFix(cornavin)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.requests.map(({ latitude }) => latitude)).toEqual([belAir.latitude, cornavin.latitude])
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')

    api.release()
    await settle()
    expect(result.current.board?.stops[0]?.name).toBe('Genève, gare Cornavin')
  })

  it.each([
    [1, BoardScreenState.LocationDenied],
    [2, BoardScreenState.NoPositionFix],
  ])('turns the position error %i into %s', async (code, state) => {
    const { result } = renderBoard()
    await act(async () => {
      geolocation.cachedError(code)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.screenState).toBe(state)
  })

  it('is NoPositionFix without any geolocation, with no position to try again', () => {
    const { result } = renderBoardWithoutGeolocation()
    expect(result.current.screenState).toBe(BoardScreenState.NoPositionFix)
    expect(result.current.retryPosition).toBeUndefined()
  })

  it('stops watching the position when unmounted', async () => {
    const { unmount } = renderBoard()
    await located(belAir)
    unmount()
    expect(geolocation.cleared).toHaveLength(1)
  })
})

describe('useNearbyBoard without looking for the position (002 FR-011b, research R7)', () => {
  it('asks no position while it does not locate, then once it does', async () => {
    let locates = false
    const { rerender } = renderHook(() => useNearbyBoard({ apiClient: api, geolocation, storage, locates }), {
      wrapper,
    })
    await settle()

    expect(geolocation.currentOptions).toBeUndefined()
    expect(geolocation.watchOptions).toBeUndefined()

    locates = true
    rerender()
    await settle()

    expect(geolocation.currentOptions).toBeDefined()
  })
})

describe('useNearbyBoard failures (FR-023)', () => {
  it('gives the failure of the request and its screen state, and does not retry at once', async () => {
    api.answer({
      outcome: ApiOutcome.Failed,
      state: BoardScreenState.ProviderUnavailable,
      code: ApiErrorCode.ProviderUnavailable,
    })
    const { result } = renderBoard()
    await located(belAir)
    await settle(5000)
    expect(result.current.screenState).toBe(BoardScreenState.ProviderUnavailable)
    expect(result.current.failureContext?.failure.code).toBe(ApiErrorCode.ProviderUnavailable)
    expect(api.requests).toHaveLength(1)
  })

  it('is NotActivated when the server refuses the token', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.NotActivated, code: ApiErrorCode.Unauthorized })
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.NotActivated)
  })

  it('goes back to Live once a refresh succeeds', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    api.answer({ outcome: ApiOutcome.Ok, value: boardAt('Genève, Bel-Air') })
    await settle(refreshInterval)
    expect(api.requests).toHaveLength(2)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.failureContext).toBeUndefined()
  })
})

describe('useNearbyBoard refresh (FR-020, FR-021)', () => {
  it('refreshes every 60 s while visible', async () => {
    renderBoard()
    await located(belAir)
    await settle(refreshInterval - 1)
    expect(api.requests).toHaveLength(1)
    await settle(1)
    expect(api.requests).toHaveLength(2)
    await settle(refreshInterval)
    expect(api.requests).toHaveLength(3)
  })

  it('pauses while the app is hidden and refreshes once visible again, at the first position (006 FR-031)', async () => {
    renderBoard()
    await located(belAir)
    await act(async () => {
      setVisibility('hidden')
      await vi.advanceTimersByTimeAsync(3 * refreshInterval)
    })
    expect(api.requests).toHaveLength(1)

    await act(async () => {
      setVisibility('visible')
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.requests).toHaveLength(1)

    await located(belAir)
    expect(api.requests).toHaveLength(2)
  })

  it('refreshes on demand, as the pull-to-refresh does', async () => {
    const { result } = renderBoard()
    await located(belAir)
    await act(async () => {
      result.current.refresh()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(api.requests).toHaveLength(2)
  })

  it('asks nothing on demand before a position is known, and keeps locating', async () => {
    const { result } = renderBoard()
    await act(async () => {
      result.current.refresh()
      await vi.advanceTimersByTimeAsync(0)
    })
    await settle()
    expect(api.requests).toEqual([])
    expect(result.current.screenState).toBe(BoardScreenState.Locating)
  })
})

function setNetwork(online: boolean): void {
  deviceOnline = online
  window.dispatchEvent(new Event(online ? 'online' : 'offline'))
}

describe('useNearbyBoard offline (review cycle 6, data-model Live ──network down──▶ Offline)', () => {
  afterEach(() => {
    setNetwork(true)
  })

  it('keeps asking while the browser says it is offline, so that the Offline state is reached', async () => {
    const { result } = renderBoard()
    await located(belAir)
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    await act(async () => {
      setNetwork(false)
      await vi.advanceTimersByTimeAsync(refreshInterval)
    })
    expect(api.requests).toHaveLength(2)
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
  })

  it('says whether the device was offline when the request failed', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    deviceOnline = false
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.failureContext?.deviceOnline).toBe(false)
    deviceOnline = true
    await settle(refreshInterval)
    expect(result.current.failureContext?.deviceOnline).toBe(true)
  })
})

describe('useNearbyBoard clock (review cycle 6, FR-018)', () => {
  it('moves the time of the board on without any new answer, so expired departures leave it and the board turns stale', async () => {
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    api.hold()
    await settle(10 * 60_000)
    expect(result.current.now).toBeGreaterThanOrEqual(now + 9 * 60_000)
    expect(result.current.screenState).toBe(BoardScreenState.Stale)
  })

  it('updates the time at once when the app becomes visible again', async () => {
    const { result } = renderBoard()
    await located(belAir)
    api.hold()
    await act(async () => {
      setVisibility('hidden')
      vi.setSystemTime(now + 20 * 60_000)
      setVisibility('visible')
      await Promise.resolve()
    })
    expect(result.current.now).toBe(now + 20 * 60_000)
  })
})

describe('useNearbyBoard failures kept steady (review cycle 6)', () => {
  it('keeps the failure on screen while a refresh is on its way, with no board yet', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.ProviderUnavailable })
    const { result } = renderBoard()
    await located(belAir)
    api.hold()
    await settle(refreshInterval)
    expect(api.requests).toHaveLength(2)
    expect(result.current.screenState).toBe(BoardScreenState.ProviderUnavailable)
  })

  it('keeps the last board of the position when a refresh fails', async () => {
    const { result } = renderBoard()
    await located(belAir)
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.ProviderUnavailable })
    await settle(refreshInterval)
    expect(result.current.screenState).toBe(BoardScreenState.ProviderUnavailable)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
    expect(result.current.board?.generatedAt).toBe(new Date(now).toISOString())
    expect(result.current.failureContext?.failedAt).toBe(now + refreshInterval)
  })

  it('turns an unexpected rejection into ServerError', async () => {
    api.rejectWith(new TypeError('unexpected'))
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.ServerError)
  })
})

describe('useNearbyBoard after a refused token (review cycle 6)', () => {
  it('stops asking the server and stops watching the position', async () => {
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.NotActivated, code: ApiErrorCode.Unauthorized })
    const watches = vi.spyOn(geolocation, 'watchPosition')
    const { result } = renderBoard()
    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.NotActivated)
    expect(geolocation.cleared).toHaveLength(1)
    expect(watches).toHaveBeenCalledTimes(1)
    await act(async () => {
      setVisibility('hidden')
      setVisibility('visible')
      result.current.refresh()
      await vi.advanceTimersByTimeAsync(3 * refreshInterval)
    })
    expect(api.requests).toHaveLength(1)
  })
})

describe('useNearbyBoard tries the position again on request (owner decision of 2026-11-20, AS-7.1)', () => {
  it('locates again after "Réessayer", and shows the board of the new fix', async () => {
    const { result } = renderBoard()
    await act(async () => {
      geolocation.cachedError(2)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.screenState).toBe(BoardScreenState.NoPositionFix)
    const watches = vi.spyOn(geolocation, 'watchPosition')

    await act(async () => {
      result.current.retryPosition?.()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(result.current.screenState).toBe(BoardScreenState.Locating)
    expect(watches).toHaveBeenCalledTimes(1)
    expect(geolocation.cleared).toHaveLength(1)

    await located(belAir)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
  })
})

describe('useNearbyBoard paused while another screen is shown (owner decision of 2026-11-20)', () => {
  it('cancels the request in flight when another screen is shown, so its late answer changes nothing (FR-008a)', async () => {
    const signals: AbortSignal[] = []
    const watched: Pick<ApiClient, 'nearby'> = {
      nearby: (request, signal) => {
        if (signal !== undefined) {
          signals.push(signal)
        }

        return api.nearby(request, signal)
      },
    }
    let active = true
    api.hold()
    const { rerender } = renderHook(
      () => useNearbyBoard({ apiClient: watched, geolocation, storage, active, isDeviceOnline: () => true }),
      { wrapper },
    )
    await located(belAir)
    expect(signals).toHaveLength(1)

    active = false
    rerender()
    await settle()
    api.release()
    await settle()

    expect(signals[0]?.aborted).toBe(true)
    expect(storage.read().lastBoard).toBeUndefined()
  })

  it('asks nothing while inactive, and asks at once when shown again', async () => {
    let active = true
    const { rerender } = renderHook(
      () => useNearbyBoard({ apiClient: api, geolocation, storage, active, isDeviceOnline: () => true }),
      { wrapper },
    )
    await located(belAir)
    expect(api.requests).toHaveLength(1)

    active = false
    rerender()
    await settle(3 * refreshInterval)
    expect(api.requests).toHaveLength(1)

    active = true
    rerender()
    await settle()
    expect(api.requests).toHaveLength(2)
  })
})
