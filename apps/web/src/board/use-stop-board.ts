import { BoardScreenState, Reach, type StopBoard } from '@nearby-departures/core'
import { useRef, useState } from 'preact/hooks'
import type { ApiClient } from '../api/api-client.ts'
import { boardScreenStateOf } from '../app/board-screen-state.ts'
import { browserIsOnline, type ShownBoard, useBoardNow, useBoardQuery } from './use-board-query.ts'
import type { BoardScreenView } from './use-nearby-board.ts'

const stopBoardKeptAfterLeavingMilliseconds = 5 * 60_000

export interface StopBoardOptions {
  apiClient: Pick<ApiClient, 'stopBoard'>
  stopId: string
  restoredBoard?: StopBoard
  isDeviceOnline?: () => boolean
  answerReusedOnOpening?: boolean
}

export interface StopBoardView extends BoardScreenView {
  answeredStopName: string | undefined
  answeredBoard: StopBoard | undefined
}

function boardOfStop(board: ShownBoard | undefined, stopId: string): ShownBoard | undefined {
  return board?.stops.some(({ id }) => id === stopId) ? board : undefined
}

export function useStopBoard({
  apiClient,
  stopId,
  restoredBoard,
  isDeviceOnline = browserIsOnline,
  answerReusedOnOpening = false,
}: StopBoardOptions): StopBoardView {
  const lastBoardRef = useRef<StopBoard | undefined>(undefined)
  const [answeredStop, setAnsweredStop] = useState<{ stopId: string; name: string; board: StopBoard }>()
  const {
    answeredBoard: answered,
    failureContext,
    answerNumber,
    latestAnswerNumber,
    refetch,
  } = useBoardQuery({
    queryKey: ['stop', stopId],
    fetchBoard: (signal) => apiClient.stopBoard(stopId, signal),
    active: true,
    keptBoard: () => boardOfStop(lastBoardRef.current ?? restoredBoard, stopId),
    onBoard: (board) => {
      lastBoardRef.current = board
      setAnsweredStop({ stopId: board.stops[0].id, name: board.stops[0].name, board })
    },
    isDeviceOnline,
    keptAfterLeavingMilliseconds: stopBoardKeptAfterLeavingMilliseconds,
    answerReusedOnOpening,
  })
  const gone = failureContext?.failure.state === BoardScreenState.StopNotFound
  const answeredBoard = gone ? undefined : boardOfStop(answered, stopId)
  const shownBoard = gone ? undefined : (answeredBoard ?? boardOfStop(restoredBoard, stopId))
  const now = useBoardNow(shownBoard, answeredBoard, Reach.FromRider)

  return {
    screenState: boardScreenStateOf({
      positionProblem: undefined,
      queriedPosition: true,
      board: answeredBoard,
      failure: failureContext?.failure,
      now,
      reach: Reach.FromRider,
    }),
    board: shownBoard,
    now,
    reach: Reach.FromRider,
    fix: undefined,
    failureContext,
    answerNumber,
    latestAnswerNumber,
    refresh: refetch,
    answeredStopName: answeredStop?.stopId === stopId ? answeredStop.name : undefined,
    answeredBoard: answeredStop?.stopId === stopId ? answeredStop.board : undefined,
  }
}
