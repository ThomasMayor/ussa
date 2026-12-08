import { BoardScreenState, type GeoPoint, Reach, StartChoiceKind, type StoredBoard } from '@nearby-departures/core'
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook } from '@testing-library/preact'
import type { ComponentChildren } from 'preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiOutcome } from '../../src/api/api-client.ts'
import { useNearbyBoard } from '../../src/board/use-nearby-board.ts'
import { NearbyOriginKind } from '../../src/favourites/favourite-answers.ts'
import { localClientStorage, seedLocalStore } from '../support/client-storage.ts'
import { type FakeGeolocation, fakeGeolocation } from '../support/fake-geolocation.ts'
import { type FakeApi, fakeNearbyApi, nearbyBoardAt } from '../support/fake-nearby-api.ts'
import { bureau, maison } from '../support/places.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const tenMinutes = 10 * 60_000
const maisonPoint: GeoPoint = { latitude: maison.latitude, longitude: maison.longitude }
const bureauPoint: GeoPoint = { latitude: bureau.latitude, longitude: bureau.longitude }
const freshBoard = nearbyBoardAt('Genève, Bel-Air', now)
const riderKeptBoard = nearbyBoardAt('Genève, Rive', now - tenMinutes)

function keptBoardOf(stopName: string): StoredBoard {
  const board = nearbyBoardAt(stopName, now - tenMinutes)

  return {
    ...board,
    stops: board.stops.map(({ id, name, latitude, longitude, modes }) => ({ id, name, latitude, longitude, modes })),
  }
}

const maisonKeptBoard = keptBoardOf('Genève, Plainpalais')

interface ShownPlace {
  place: GeoPoint | undefined
  savedPlaceId: string | undefined
}

const maisonShown: ShownPlace = { place: maisonPoint, savedPlaceId: maison.id }

let api: FakeApi
let geolocation: FakeGeolocation
let queryClient: QueryClient

function wrapper({ children }: { children?: ComponentChildren }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

function renderBoard(shown: ShownPlace) {
  const storage = localClientStorage()

  return renderHook(
    (props: ShownPlace) =>
      useNearbyBoard({ apiClient: api, geolocation, storage, isDeviceOnline: () => false, ...props }),
    { wrapper, initialProps: shown },
  )
}

async function settle(milliseconds = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds)
  })
}

function seedTheReopenPlace(): void {
  seedLocalStore({
    favourites: [maison, bureau],
    lastBoard: riderKeptBoard,
    startChoice: { kind: StartChoiceKind.Place, placeId: maison.id, board: maisonKeptBoard },
  })
}

beforeEach(() => {
  notifyManager.setScheduler(queueMicrotask)
  vi.useFakeTimers()
  vi.setSystemTime(now)
  api = fakeNearbyApi(freshBoard)
  window.localStorage.clear()
  geolocation = fakeGeolocation()
  queryClient = new QueryClient()
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.useRealTimers()
})

describe('the nearby board around a saved place (003 G11, FR-013a, FR-014, FR-015, AS-3.3, AS-3.6, AS-3.8)', () => {
  it('asks around the point of the place, as a position, and tells the answers wrapper which place it is', async () => {
    seedTheReopenPlace()
    const { result } = renderBoard({ place: maisonPoint, savedPlaceId: maison.id })
    await settle()

    expect(api.requests).toHaveLength(1)
    expect(api.requests[0]).toMatchObject(maisonPoint)
    expect(JSON.stringify(api.requests)).not.toMatch(/Maison|5f0c1a52/)
    expect(api.origins).toEqual([{ kind: NearbyOriginKind.SavedPlace, placeId: maison.id }])
    expect(result.current.reach).toBe(Reach.NotJudged)
    expect(result.current.answeredBoard).toEqual(freshBoard)
  })

  it('never looks for the position of the rider', async () => {
    seedTheReopenPlace()
    const locating = vi.spyOn(geolocation, 'getCurrentPosition')
    const watching = vi.spyOn(geolocation, 'watchPosition')
    renderBoard({ place: maisonPoint, savedPlaceId: maison.id })
    await settle(120_000)

    expect(locating).not.toHaveBeenCalled()
    expect(watching).not.toHaveBeenCalled()
  })

  it('shows the kept board of the reopen place at once, while its fresh board is asked for', async () => {
    seedTheReopenPlace()
    api.hold()
    const { result } = renderBoard({ place: maisonPoint, savedPlaceId: maison.id })

    expect(result.current.board?.stops[0]?.name).toBe('Genève, Plainpalais')
    expect(result.current.screenState).toBe(BoardScreenState.Loading)

    await act(() => {
      api.release()
    })
    await settle()
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Bel-Air')
    expect(result.current.screenState).toBe(BoardScreenState.Live)
  })

  it('shows the kept board of the reopen place offline, with its age, as the offline state', async () => {
    seedTheReopenPlace()
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    const { result } = renderBoard({ place: maisonPoint, savedPlaceId: maison.id })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board?.stops[0]?.name).toBe('Genève, Plainpalais')
    expect(result.current.board?.generatedAt).toBe(maisonKeptBoard.generatedAt)
  })

  it("shows no board of another area for a saved place that is not the reopen place: 001's offline state alone", async () => {
    seedTheReopenPlace()
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    const { result } = renderBoard({ place: bureauPoint, savedPlaceId: bureau.id })

    expect(result.current.board).toBeUndefined()

    await settle()
    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board).toBeUndefined()
  })

  it('never shows the kept board of one place under another, from the first render', async () => {
    seedTheReopenPlace()
    api.hold()
    const boards: string[] = []
    const storage = localClientStorage()
    const { rerender } = renderHook(
      (props: ShownPlace) => {
        const view = useNearbyBoard({ apiClient: api, geolocation, storage, ...props })
        boards.push(`${props.savedPlaceId ?? 'none'} ${view.board?.stops[0]?.name ?? 'no board'}`)

        return view
      },
      { wrapper, initialProps: maisonShown },
    )

    rerender({ place: bureauPoint, savedPlaceId: bureau.id })
    await settle()

    expect(boards.filter((shown) => shown.startsWith(bureau.id))).not.toContain(`${bureau.id} Genève, Plainpalais`)
    expect(new Set(boards.filter((shown) => shown.startsWith(bureau.id)))).toEqual(new Set([`${bureau.id} no board`]))
  })

  it('never shows the kept board of a place around an unsaved point, nor around the rider', () => {
    seedTheReopenPlace()
    api.hold()
    const unsaved = renderBoard({ place: maisonPoint, savedPlaceId: undefined })
    expect(unsaved.result.current.board).toBeUndefined()
    unsaved.unmount()

    const rider = renderBoard({ place: undefined, savedPlaceId: undefined })
    expect(rider.result.current.board?.stops[0]?.name).toBe('Genève, Rive')
  })

  it("asks nothing more when the place in use is saved: same point, same board, and the next answer is the place's", async () => {
    const { result, rerender } = renderBoard({ place: maisonPoint, savedPlaceId: undefined })
    await settle()
    expect(api.origins).toEqual([{ kind: NearbyOriginKind.UnsavedPlace }])
    const shown = result.current.board

    rerender({ place: maisonPoint, savedPlaceId: maison.id })
    await settle()
    expect(api.requests).toHaveLength(1)
    expect(result.current.board).toBe(shown)

    await settle(60_000)
    expect(api.origins.at(-1)).toEqual({ kind: NearbyOriginKind.SavedPlace, placeId: maison.id })
  })

  it('keeps the answer on screen, with its distances, when a later refresh fails on the reopen place (review H)', async () => {
    seedTheReopenPlace()
    const { result } = renderBoard({ place: maisonPoint, savedPlaceId: maison.id })
    await settle()
    expect(result.current.board).toEqual(freshBoard)

    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })
    await settle(60_000)

    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board).toEqual(freshBoard)
    expect(JSON.stringify(result.current.board)).toMatch(/walkingDistanceMeters/)
  })

  it('never keeps the answer of one place for another when a request fails', async () => {
    seedTheReopenPlace()
    const { result, rerender } = renderBoard({ place: maisonPoint, savedPlaceId: maison.id })
    await settle()
    api.answer({ outcome: ApiOutcome.Failed, state: BoardScreenState.Offline })

    rerender({ place: bureauPoint, savedPlaceId: bureau.id })
    await settle()

    expect(result.current.screenState).toBe(BoardScreenState.Offline)
    expect(result.current.board).toBeUndefined()
  })

  it('never writes the answer around a saved place as the kept nearby board (FR-010b)', async () => {
    seedTheReopenPlace()
    const storage = localClientStorage()
    renderHook(
      () => useNearbyBoard({ apiClient: api, geolocation, storage, place: maisonPoint, savedPlaceId: maison.id }),
      { wrapper },
    )
    await settle()

    expect(storage.read().lastBoard?.stops[0]?.name).toBe('Genève, Rive')
  })
})
