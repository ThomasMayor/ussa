import {
  ApiErrorCode,
  BoardScreenState,
  type Departure,
  type NearbyBoard,
  Reach,
  TransportMode,
} from '@nearby-departures/core'
import { describe, expect, it } from 'vitest'
import { ApiOutcome, type ApiFailure, type FailureScreenState } from '../../src/api/api-client.ts'
import { PositionProblem } from '../../src/position/position-source.ts'
import { boardScreenStateOf, type ScreenStateInput } from '../../src/app/board-screen-state.ts'

const now = Date.parse('2026-11-19T07:42:10.512+01:00')
const minute = 60_000

const stop = {
  id: 'ch:1:sloid:87387',
  name: 'Genève, Bel-Air',
  latitude: 46.2047,
  longitude: 6.143,
  modes: [TransportMode.Bus, TransportMode.Tram],
  distanceMeters: 12,
  walkingDistanceMeters: 20,
}

function departureAt(effectiveAt: number): Departure {
  return {
    stopId: stop.id,
    lineId: 'ojp:91014:_x0020_',
    directionId: 'H',
    lineCode: '14',
    mode: TransportMode.Tram,
    destination: 'P+R Bernex',
    destinationId: 'ch:1:sloid:93085',
    timetabledAt: new Date(effectiveAt).toISOString(),
    cancelled: false,
    extraTrip: false,
    tripId: `2026-11-19|${String(effectiveAt)}`,
    situationIds: [],
  }
}

const board: NearbyBoard = {
  generatedAt: new Date(now).toISOString(),
  stops: [stop],
  departures: [departureAt(now + 4 * minute)],
  hiddenModes: [],
}

function failure(state: FailureScreenState, code?: ApiErrorCode): ApiFailure {
  return { outcome: ApiOutcome.Failed, state, ...(code === undefined ? {} : { code }) }
}

const located: ScreenStateInput = {
  positionProblem: undefined,
  queriedPosition: true,
  board,
  failure: undefined,
  now,
  reach: Reach.FromRider,
}

describe('boardScreenStateOf (data-model state transitions)', () => {
  it('is Locating until a position is queried', () => {
    expect(boardScreenStateOf({ ...located, queriedPosition: false, board: undefined })).toBe(BoardScreenState.Locating)
  })

  it.each([
    [PositionProblem.Denied, BoardScreenState.LocationDenied],
    [PositionProblem.NoFix, BoardScreenState.NoPositionFix],
  ])('turns the position problem %s into %s while no position is queried', (positionProblem, state) => {
    expect(boardScreenStateOf({ ...located, queriedPosition: false, board: undefined, positionProblem })).toBe(state)
  })

  it('keeps the board of a queried position when the position fails later', () => {
    expect(boardScreenStateOf({ ...located, positionProblem: PositionProblem.NoFix })).toBe(BoardScreenState.Live)
  })

  it('is Loading once a position is queried and before its board arrives', () => {
    expect(boardScreenStateOf({ ...located, board: undefined })).toBe(BoardScreenState.Loading)
  })

  it('is Live with a board that has departures ahead', () => {
    expect(boardScreenStateOf(located)).toBe(BoardScreenState.Live)
  })

  it('is NoStopNearby for a board without stops', () => {
    expect(boardScreenStateOf({ ...located, board: { ...board, stops: [], departures: [] } })).toBe(
      BoardScreenState.NoStopNearby,
    )
  })

  it('is EmptyBoard when no departure of the board is left in the window', () => {
    expect(boardScreenStateOf({ ...located, board: { ...board, departures: [] } })).toBe(BoardScreenState.EmptyBoard)
    expect(boardScreenStateOf({ ...located, board: { ...board, departures: [departureAt(now - 6 * minute)] } })).toBe(
      BoardScreenState.EmptyBoard,
    )
  })

  it('stays Live while only a just departed departure is left, which is still shown', () => {
    expect(boardScreenStateOf({ ...located, board: { ...board, departures: [departureAt(now - 2 * minute)] } })).toBe(
      BoardScreenState.Live,
    )
  })

  it('stays Live while only a cancelled departure of the last 5 minutes is left, which its row still shows', () => {
    const cancelledAndGone = { ...departureAt(now - 2 * minute), cancelled: true }
    expect(boardScreenStateOf({ ...located, board: { ...board, departures: [cancelledAndGone] } })).toBe(
      BoardScreenState.Live,
    )
  })

  it('stays Live while only cancelled departures are ahead, since they stay visible', () => {
    const cancelledAhead = { ...departureAt(now + 4 * minute), cancelled: true }
    expect(boardScreenStateOf({ ...located, board: { ...board, departures: [cancelledAhead] } })).toBe(
      BoardScreenState.Live,
    )
  })

  it.each([
    BoardScreenState.Offline,
    BoardScreenState.ProviderUnavailable,
    BoardScreenState.QuotaReached,
    BoardScreenState.ServerError,
  ] as const)('shows the failure %s, with or without a last board', (state) => {
    expect(boardScreenStateOf({ ...located, failure: failure(state) })).toBe(state)
    expect(boardScreenStateOf({ ...located, board: undefined, failure: failure(state) })).toBe(state)
  })

  it('is NotActivated after a 401, whatever the position', () => {
    const unauthorised = failure(BoardScreenState.NotActivated, ApiErrorCode.Unauthorized)
    expect(boardScreenStateOf({ ...located, failure: unauthorised })).toBe(BoardScreenState.NotActivated)
    expect(
      boardScreenStateOf({
        ...located,
        queriedPosition: false,
        positionProblem: PositionProblem.Denied,
        failure: unauthorised,
      }),
    ).toBe(BoardScreenState.NotActivated)
  })
})

describe('boardScreenStateOf freshness (FR-022, SC-005)', () => {
  const second = 1000

  it('stays Live while the board is at most 2 min old', () => {
    expect(boardScreenStateOf({ ...located, now: now + 120 * second })).toBe(BoardScreenState.Live)
  })

  it('is Stale beyond 2 min, so an old board is never shown as live', () => {
    expect(boardScreenStateOf({ ...located, now: now + 120 * second + 1 })).toBe(BoardScreenState.Stale)
  })

  it('reports the failure rather than Stale when the refresh failed', () => {
    expect(
      boardScreenStateOf({ ...located, now: now + 5 * minute, failure: failure(BoardScreenState.ProviderUnavailable) }),
    ).toBe(BoardScreenState.ProviderUnavailable)
  })

  it('reports Stale rather than an empty board for an old board with nothing left, which proves nothing (review cycle 9)', () => {
    expect(boardScreenStateOf({ ...located, now: now + 10 * minute })).toBe(BoardScreenState.Stale)
  })

  it('reports an empty board for a fresh board with nothing left to show', () => {
    const gone = { ...board, departures: [departureAt(now - 6 * minute)] }
    expect(boardScreenStateOf({ ...located, board: gone })).toBe(BoardScreenState.EmptyBoard)
  })
})
