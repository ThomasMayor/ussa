import { ApiErrorCode, BoardScreenState, type StopBoard, TransportMode } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ApiClient, type ApiFailure, ApiOutcome, type ApiResult } from '../../src/api/api-client.ts'
import { useStopBoard } from '../../src/board/use-stop-board.ts'

const now = Date.parse('2026-11-19T08:15:09.303+01:00')
const minute = 60_000
const plainpalais = {
  id: 'ch:1:sloid:87907',
  name: 'Genève, Plainpalais',
  latitude: 46.198,
  longitude: 6.1428,
  modes: [TransportMode.Bus, TransportMode.Tram],
}
const board: StopBoard = {
  generatedAt: new Date(now).toISOString(),
  stops: [plainpalais],
  departures: [
    {
      stopId: plainpalais.id,
      lineId: 'ojp:91015:A',
      directionId: 'H',
      lineCode: '15',
      mode: TransportMode.Tram,
      destination: 'Nations',
      destinationId: 'ch:1:sloid:8592',
      timetabledAt: new Date(now + 4 * minute).toISOString(),
      cancelled: false,
      extraTrip: false,
      tripId: '2026-11-19|15',
      situationIds: [],
    },
  ],
  hiddenModes: [],
}

let answer: ApiResult<StopBoard>
let asked: string[]
let queryClient: QueryClient

const apiClient: Pick<ApiClient, 'stopBoard'> = {
  stopBoard: (stopId) => {
    asked.push(stopId)
    return Promise.resolve(answer)
  },
}

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function renderStopBoard() {
  return renderHook(
    ({ stopId }: { stopId: string }) => useStopBoard({ apiClient, stopId, isDeviceOnline: () => true }),
    { wrapper, initialProps: { stopId: plainpalais.id } },
  )
}

async function settle(milliseconds = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
  answer = { outcome: ApiOutcome.Ok, value: board }
  asked = []
  queryClient = new QueryClient()
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.useRealTimers()
})

describe('useStopBoard (AS-7.3: the same states as the nearby board)', () => {
  it('is Loading, then Live with the board of the stop', async () => {
    const { result } = renderStopBoard()
    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    await settle()
    expect(asked).toEqual([plainpalais.id])
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    expect(result.current.board?.stops).toEqual([plainpalais])
    expect(result.current.fix).toBeUndefined()
  })

  it('refreshes every 60 s and turns stale beyond 2 min', async () => {
    const { result } = renderStopBoard()
    await settle()
    await settle(59_999)
    expect(asked).toHaveLength(1)
    await settle(1)
    expect(asked).toHaveLength(2)
    await settle(59_999)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
    await settle(2)
    expect(result.current.screenState).toBe(BoardScreenState.Stale)
  })

  it('keeps the board with the failure when a refresh fails', async () => {
    const { result } = renderStopBoard()
    await settle()
    answer = {
      outcome: ApiOutcome.Failed,
      state: BoardScreenState.ProviderUnavailable,
      code: ApiErrorCode.ProviderUnavailable,
    }
    await settle(60_000)
    expect(result.current.screenState).toBe(BoardScreenState.ProviderUnavailable)
    expect(result.current.board?.stops).toEqual([plainpalais])
  })

  it('stops asking after a refused token', async () => {
    answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.NotActivated, code: ApiErrorCode.Unauthorized }
    const { result } = renderStopBoard()
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.NotActivated)
    await settle(90_000)
    expect(asked).toHaveLength(1)
  })

  it('asks the board of the new stop when the stop changes', async () => {
    const bains = { ...plainpalais, id: 'ch:1:sloid:87908', name: 'Genève, Bains' }
    const { result, rerender } = renderStopBoard()
    await settle()
    answer = { outcome: ApiOutcome.Ok, value: { ...board, stops: [bains] } }
    rerender({ stopId: bains.id })
    await settle()
    expect(asked).toEqual([plainpalais.id, bains.id])
    expect(result.current.board?.stops).toEqual([bains])
  })

  it('never shows the board of the previous stop under the new one, even when the new one fails', async () => {
    const bains = { ...plainpalais, id: 'ch:1:sloid:87908', name: 'Genève, Bains' }
    const { result, rerender } = renderStopBoard()
    await settle()
    answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }
    rerender({ stopId: bains.id })
    expect(result.current.board).toBeUndefined()
    await settle()
    expect(result.current.board).toBeUndefined()
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
  })

  it('stops asking for a stop that is no longer in the stop list (owner decision, review cycle 12)', async () => {
    answer = {
      outcome: ApiOutcome.Failed,
      state: BoardScreenState.StopNotFound,
      code: ApiErrorCode.InvalidRequest,
    }
    const { result } = renderStopBoard()
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.StopNotFound)
    await settle(90_000)
    expect(asked).toHaveLength(1)
  })

  it('numbers every answer, also a failure the same as the last, so a retry knows when it is over', async () => {
    const { result } = renderStopBoard()
    await settle()
    const afterFirstBoard = result.current.answerNumber
    answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }
    await act(() => {
      result.current.refresh()
    })
    await settle()
    const afterFirstFailure = result.current.answerNumber
    await act(() => {
      result.current.refresh()
    })
    await settle()

    expect(afterFirstFailure).toBe(afterFirstBoard + 1)
    expect(result.current.answerNumber).toBe(afterFirstBoard + 2)
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
  })

  it('keeps the answer of a stop for a while after its screen leaves, so Retour from its search shows it at once (decision 37)', async () => {
    const first = renderStopBoard()
    await settle()
    first.unmount()
    await settle(4 * minute)
    answer = { outcome: ApiOutcome.Ok, value: { ...board, generatedAt: new Date(Date.now()).toISOString() } }

    const { result } = renderStopBoard()

    expect(result.current.screenState).toBe(BoardScreenState.Stale)
    expect(result.current.board?.stops).toEqual([plainpalais])
    await settle()
    expect(asked).toHaveLength(2)
    expect(result.current.screenState).toBe(BoardScreenState.Live)
  })

  it('drops the answer of a stop once its screen has been gone longer than the 5 min keep', async () => {
    const first = renderStopBoard()
    await settle()
    first.unmount()
    await settle(5 * minute + 1000)

    const { result } = renderStopBoard()

    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board).toBeUndefined()
  })

  it('keeps the kept board under the failure when the refresh after Retour fails', async () => {
    const first = renderStopBoard()
    await settle()
    first.unmount()
    answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }

    const { result } = renderStopBoard()
    await settle()

    expect(asked).toHaveLength(2)
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board?.stops).toEqual([plainpalais])
  })

  it('numbers on from the kept answer when the screen comes back, never down', async () => {
    const first = renderStopBoard()
    await settle()
    await act(() => {
      first.result.current.refresh()
    })
    await settle()
    const before = first.result.current.answerNumber
    first.unmount()

    const { result } = renderStopBoard()
    await settle()

    expect(result.current.answerNumber).toBeGreaterThan(before)
  })

  it('is EmptyBoard for a stop without departures in the hour', async () => {
    answer = { outcome: ApiOutcome.Ok, value: { ...board, departures: [] } }
    const { result } = renderStopBoard()
    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.EmptyBoard)
  })
})

describe('useStopBoard with the kept favourite board (FR-008d, research R5)', () => {
  const keptEarlier: StopBoard = { ...board, generatedAt: new Date(now - 20 * minute).toISOString() }

  function renderWithKept(restoredBoard: StopBoard, stopId = plainpalais.id) {
    return renderHook(() => useStopBoard({ apiClient, stopId, restoredBoard, isDeviceOnline: () => true }), {
      wrapper,
    })
  }

  it('shows the kept board of this stop first, while its board loads', () => {
    const { result } = renderWithKept(keptEarlier)

    expect(result.current.screenState).toBe(BoardScreenState.Loading)
    expect(result.current.board).toEqual(keptEarlier)
  })

  const offline: ApiFailure = { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }
  const indexUnavailable: ApiFailure = {
    outcome: ApiOutcome.Failed,
    state: BoardScreenState.ServerError,
    code: ApiErrorCode.StopIndexUnavailable,
  }

  it.each([
    ['offline', offline],
    ['the stop index unavailable', indexUnavailable],
  ])('keeps the kept board, with its age, under a failure: %s', async (_, failure) => {
    answer = failure
    const { result } = renderWithKept(keptEarlier)
    await settle()

    expect(result.current.screenState).toBe(failure.state)
    expect(result.current.board).toEqual(keptEarlier)
  })

  it('never shows a kept board of another stop', () => {
    const { result } = renderWithKept(keptEarlier, 'ch:1:sloid:87387')

    expect(result.current.board).toBeUndefined()
  })

  it('hides the kept board under "no longer in the stop list"', async () => {
    answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.StopNotFound, code: ApiErrorCode.InvalidRequest }
    const { result } = renderWithKept(keptEarlier)
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.StopNotFound)
    expect(result.current.board).toBeUndefined()
  })

  it("gives the stop's answered name from this session's answers only", async () => {
    const renamed = {
      ...keptEarlier,
      stops: [{ ...plainpalais, name: 'Genève, Plainpalais (kept)' }],
    } satisfies StopBoard
    answer = { outcome: ApiOutcome.Failed, state: BoardScreenState.Offline }
    const { result } = renderWithKept(renamed)

    expect(result.current.answeredStopName).toBeUndefined()

    await settle()
    expect(result.current.answeredStopName).toBeUndefined()

    answer = { outcome: ApiOutcome.Ok, value: board }
    await act(() => {
      result.current.refresh()
    })
    await settle()
    expect(result.current.answeredStopName).toBe(plainpalais.name)
  })
})
