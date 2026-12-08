import {
  BoardScreenState,
  boardRefreshIntervalMilliseconds,
  judgedWalkingDistanceOf,
  type NearbyBoard,
  nextReachabilityChangeAt,
  nextWindowChangeAt,
  type Reach,
  type ReachableStop,
  staleAfterMilliseconds,
  type StoredBoard,
  never,
} from '@nearby-departures/core'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'preact/hooks'
import { type ApiFailure, ApiOutcome, type ApiResult } from '../api/api-client.ts'
import type { FailureContext } from '../states/state-copy.ts'
import { useNow } from './use-now.ts'

let lastAnswerNumber = 0

function nextAnswerNumber(): number {
  lastAnswerNumber += 1

  return lastAnswerNumber
}

export type ShownBoard = NearbyBoard | StoredBoard

interface BoardAnswer {
  board: ShownBoard | undefined
  failure: FailureContext | undefined
  answerNumber: number
}

export interface BoardQueryOptions<Board extends ShownBoard> {
  queryKey: readonly unknown[]
  fetchBoard: ((signal: AbortSignal) => Promise<ApiResult<Board>>) | undefined
  active: boolean
  keptBoard: () => ShownBoard | undefined
  onBoard: (board: Board) => void
  isDeviceOnline: () => boolean
  keepsAnswerOf?: (previousKey: readonly unknown[]) => boolean
  stillWanted?: () => boolean
  keptAfterLeavingMilliseconds?: number
  answerReusedOnOpening?: boolean
}

export interface BoardQuery {
  answeredBoard: ShownBoard | undefined
  failureContext: FailureContext | undefined
  unauthorised: boolean
  answerNumber: number
  latestAnswerNumber: () => number
  refetch: () => void
}

const unexpectedFailure: ApiFailure = { outcome: ApiOutcome.Failed, state: BoardScreenState.ServerError }

function endsAsking(failure: ApiFailure | undefined): boolean {
  const state = failure?.state
  switch (state) {
    case BoardScreenState.NotActivated:
    case BoardScreenState.StopNotFound:
      return true
    case undefined:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return false
    default:
      return never(state)
  }
}

function isRefused(answer: BoardAnswer | undefined): boolean {
  return answer?.failure?.failure.state === BoardScreenState.NotActivated
}

export function browserIsOnline(): boolean {
  return navigator.onLine
}

export function useBoardQuery<Board extends ShownBoard>({
  queryKey,
  fetchBoard,
  active,
  keptBoard,
  onBoard,
  isDeviceOnline,
  keepsAnswerOf = () => true,
  stillWanted = () => true,
  keptAfterLeavingMilliseconds = 0,
  answerReusedOnOpening = false,
}: BoardQueryOptions<Board>): BoardQuery {
  const queryClient = useQueryClient()
  const cachedAnswer = () => queryClient.getQueryData<BoardAnswer>(queryKey)
  useEffect(() => {
    if (!active) {
      void queryClient.cancelQueries({ queryKey, exact: true })
    }
  }, [active, queryClient, queryKey])

  const query = useQuery({
    queryKey,
    queryFn:
      fetchBoard === undefined
        ? skipToken
        : async ({ signal }): Promise<BoardAnswer> => {
            let result: ApiResult<Board>
            try {
              result = await fetchBoard(signal)
            } catch (error) {
              if (signal.aborted) {
                throw error
              }

              result = unexpectedFailure
            }

            signal.throwIfAborted()

            const answerNumber = nextAnswerNumber()
            switch (result.outcome) {
              case ApiOutcome.Ok:
                onBoard(result.value)
                return { board: result.value, failure: undefined, answerNumber }
              case ApiOutcome.Failed:
                return {
                  board: keptBoard() ?? cachedAnswer()?.board,
                  failure: { failure: result, failedAt: Date.now(), deviceOnline: isDeviceOnline() },
                  answerNumber,
                }
              default:
                return never(result)
            }
          },
    enabled: (current) => active && stillWanted() && !endsAsking(current.state.data?.failure?.failure),
    networkMode: 'always',
    refetchInterval: boardRefreshIntervalMilliseconds,
    staleTime: answerReusedOnOpening ? boardRefreshIntervalMilliseconds : 0,
    refetchOnWindowFocus: 'always',
    retry: false,
    gcTime: keptAfterLeavingMilliseconds,
    placeholderData: (previous, previousQuery) =>
      previousQuery !== undefined && keepsAnswerOf(previousQuery.queryKey) && !isRefused(previous)
        ? previous
        : undefined,
  })
  const failureContext = query.data?.failure
  const unauthorised = isRefused(query.data)
  return {
    answeredBoard: query.data?.board,
    failureContext,
    unauthorised,
    answerNumber: query.data?.answerNumber ?? 0,
    latestAnswerNumber: () => cachedAnswer()?.answerNumber ?? query.data?.answerNumber ?? 0,
    refetch: () => {
      if (fetchBoard !== undefined && !endsAsking(failureContext?.failure)) {
        void query.refetch()
      }
    },
  }
}

export function useBoardNow(
  shownBoard: ShownBoard | undefined,
  answeredBoard: ShownBoard | undefined,
  reach: Reach,
): number {
  const reachableStops: readonly ReachableStop[] = shownBoard?.stops ?? []
  const walkingDistances = new Map(reachableStops.map(({ id, walkingDistanceMeters }) => [id, walkingDistanceMeters]))
  const walkingDistanceOf = (stopId: string): number | undefined =>
    judgedWalkingDistanceOf(reach, walkingDistances.get(stopId))
  return useNow((current) => {
    const staleAt =
      answeredBoard === undefined ? undefined : Date.parse(answeredBoard.generatedAt) + staleAfterMilliseconds + 1
    const changes = [
      ...(staleAt !== undefined && staleAt > current ? [staleAt] : []),
      ...[
        nextWindowChangeAt(shownBoard?.departures ?? [], current),
        nextReachabilityChangeAt(shownBoard?.departures ?? [], walkingDistanceOf, current),
      ].filter((change) => change !== undefined),
    ]
    return changes.length === 0 ? undefined : Math.min(...changes)
  })
}
