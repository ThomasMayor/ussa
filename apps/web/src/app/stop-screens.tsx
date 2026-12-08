import { AnsweredBoardKind, Reach, type StopBoard, withAnsweredStartBoard } from '@nearby-departures/core'
import type { KeptList } from '../board/board-list.tsx'
import { BoardKind, BoardScreen } from '../board/board-screen.tsx'
import { stopBoardKeyOf } from '../board/board-screen-rules.tsx'
import { useStopBoard } from '../board/use-stop-board.ts'
import type { LineOpening } from '../line/line-opening.ts'
import { LineScreen } from '../line/line-screen.tsx'
import { type AppApiClient, answersOnScreen } from './screen-rules.ts'
import type { BoardTiming } from './timing.ts'
import type { ArrivalKind, LineScreenEntry, ReturnTarget, StopScreen } from './use-screen-history.ts'

interface StopBoardScreenProps {
  apiClient: AppApiClient
  stop: StopScreen
  restoredBoard: StopBoard | undefined
  onBack: () => void
  onBackToStart: () => void
  onStartScreen: () => void
  onSearch: (returnTo: ReturnTarget) => void
  onBoardShown: ((timing: BoardTiming) => void) | undefined
  onOpenLine: (opening: LineOpening) => void
  arrival: ArrivalKind
  heardReasons: Map<string, string>
  keptLists: Map<string, KeptList>
}

export function StopBoardScreen({
  apiClient,
  stop,
  restoredBoard,
  onBack,
  onBackToStart,
  onStartScreen,
  onSearch,
  onBoardShown,
  onOpenLine,
  arrival,
  heardReasons,
  keptLists,
}: StopBoardScreenProps) {
  const view = useStopBoard({
    apiClient,
    stopId: stop.stopId,
    ...(restoredBoard === undefined ? {} : { restoredBoard }),
  })
  const answer = answersOnScreen(view.screenState) ? view.answeredBoard : undefined

  return (
    <BoardScreen
      view={view}
      chrome={{
        kind: BoardKind.Stop,
        stopId: stop.stopId,
        stopName: stop.stopName,
        favourite: { id: stop.stopId, name: stop.stopName, modes: stop.stopModes },
        startWay: stop.startWay,
        onMarked:
          answer === undefined
            ? undefined
            : (store) => withAnsweredStartBoard(store, { kind: AnsweredBoardKind.Stop, board: answer }),
        onBack,
        onBackToStart,
        onStartScreen,
        onSearch,
        onBoardShown,
        onOpenLine,
      }}
      arrival={arrival}
      returnTo={stop.returnTo}
      heardReasons={heardReasons}
      keptLists={keptLists}
    />
  )
}

interface StopLineScreenProps {
  apiClient: AppApiClient
  line: LineScreenEntry
  stopId: string
  restoredBoard: StopBoard | undefined
  onBack: () => void
  arrival: ArrivalKind
  heardReasons: Map<string, string>
}

export function StopLineScreen({
  apiClient,
  line,
  stopId,
  restoredBoard,
  onBack,
  arrival,
  heardReasons,
}: StopLineScreenProps) {
  const view = useStopBoard({
    apiClient,
    stopId,
    ...(restoredBoard === undefined ? {} : { restoredBoard }),
    answerReusedOnOpening: true,
  })

  return (
    <LineScreen
      view={view}
      line={line}
      reach={Reach.NotJudged}
      arrival={arrival}
      returnTo={line.returnTo}
      boardKey={stopBoardKeyOf(stopId)}
      heardReasons={heardReasons}
      onBack={onBack}
    />
  )
}
