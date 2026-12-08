import {
  BoardFreshness,
  BoardScreenState,
  boardFreshnessOf,
  groupWayOuts,
  type StoredBoard,
  never,
  type Reach,
} from '@nearby-departures/core'
import type { ApiFailure } from '../api/api-client.ts'
import { PositionProblem } from '../position/position-source.ts'

export interface ScreenStateInput {
  positionProblem: PositionProblem | undefined
  queriedPosition: boolean
  board: StoredBoard | undefined
  failure: ApiFailure | undefined
  now: number
  reach: Reach
}

function withoutPosition(problem: PositionProblem | undefined): BoardScreenState {
  switch (problem) {
    case undefined:
      return BoardScreenState.Locating
    case PositionProblem.Denied:
      return BoardScreenState.LocationDenied
    case PositionProblem.NoFix:
      return BoardScreenState.NoPositionFix
    default:
      return never(problem)
  }
}

export function boardScreenStateOf({
  positionProblem,
  queriedPosition,
  board,
  failure,
  now,
  reach,
}: ScreenStateInput): BoardScreenState {
  if (failure?.state === BoardScreenState.NotActivated) {
    return BoardScreenState.NotActivated
  }

  if (!queriedPosition) {
    return withoutPosition(positionProblem)
  }

  if (failure !== undefined) {
    return failure.state
  }

  if (board === undefined) {
    return BoardScreenState.Loading
  }

  if (board.stops.length === 0) {
    return BoardScreenState.NoStopNearby
  }

  if (boardFreshnessOf(board.generatedAt, now, true) === BoardFreshness.Stale) {
    return BoardScreenState.Stale
  }

  if (groupWayOuts(board.departures, now, board.stops, reach).length === 0) {
    return BoardScreenState.EmptyBoard
  }

  return BoardScreenState.Live
}
