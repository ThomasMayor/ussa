import {
  AnsweredBoardKind,
  type AnsweredBoard,
  BoardScreenState,
  type ClientStore,
  type NearbyBoard,
  type NearbyRequest,
  never,
  type Stop,
  withAnsweredStartBoard,
  withStopRemoved,
  withStopsSeen,
} from '@nearby-departures/core'
import { type ApiClient, type ApiResult, ApiOutcome } from '../api/api-client.ts'
import type { ClientStorage } from '../storage/client-store.ts'

type FavouriteStorage = Pick<ClientStorage, 'update'>

function withAnswer(stops: readonly Stop[], answered: AnsweredBoard | undefined) {
  return (store: ClientStore): ClientStore => {
    const seen = withStopsSeen(store.favourites, stops)
    const withSeen = seen === store.favourites ? store : { ...store, favourites: seen }

    return answered === undefined ? withSeen : withAnsweredStartBoard(withSeen, answered)
  }
}

function answeredNow<Value>(result: ApiResult<Value>, signal: AbortSignal | undefined): Value | undefined {
  if (signal?.aborted === true || result.outcome !== ApiOutcome.Ok) {
    return undefined
  }

  return result.value
}

export enum NearbyOriginKind {
  Rider = 'Rider',
  UnsavedPlace = 'UnsavedPlace',
  SavedPlace = 'SavedPlace',
}

export type NearbyOrigin =
  | { kind: NearbyOriginKind.Rider }
  | { kind: NearbyOriginKind.UnsavedPlace }
  | { kind: NearbyOriginKind.SavedPlace; placeId: string }

export const riderOrigin: NearbyOrigin = { kind: NearbyOriginKind.Rider }

export type NearbyAsker = (
  request: NearbyRequest,
  signal?: AbortSignal,
  origin?: NearbyOrigin,
) => Promise<ApiResult<NearbyBoard>>

export interface BoardApi extends Pick<ApiClient, 'searchStops' | 'stopBoard'> {
  nearby: NearbyAsker
}

function answeredBoardOf(origin: NearbyOrigin, board: NearbyBoard): AnsweredBoard | undefined {
  switch (origin.kind) {
    case NearbyOriginKind.Rider:
      return { kind: AnsweredBoardKind.Nearby }
    case NearbyOriginKind.UnsavedPlace:
      return undefined
    case NearbyOriginKind.SavedPlace:
      return { kind: AnsweredBoardKind.Place, placeId: origin.placeId, board }
    default:
      return never(origin)
  }
}

export function withFavouriteAnswers(
  apiClient: Pick<ApiClient, 'nearby' | 'searchStops' | 'stopBoard'>,
  storage: FavouriteStorage,
): BoardApi {
  return {
    async nearby(request, signal, origin = riderOrigin) {
      const result = await apiClient.nearby(request, signal)
      const board = answeredNow(result, signal)

      if (board !== undefined) {
        void storage.update(withAnswer(board.stops, answeredBoardOf(origin, board)))
      }

      return result
    },
    async searchStops(query, position, signal) {
      const result = await apiClient.searchStops(query, position, signal)
      const found = answeredNow(result, signal)

      if (found !== undefined) {
        void storage.update(withAnswer(found.stops, undefined))
      }

      return result
    },
    async stopBoard(stopId, signal) {
      const result = await apiClient.stopBoard(stopId, signal)
      const board = answeredNow(result, signal)

      if (board !== undefined) {
        void storage.update(withAnswer(board.stops, { kind: AnsweredBoardKind.Stop, board }))
      } else if (
        signal?.aborted !== true &&
        result.outcome === ApiOutcome.Failed &&
        result.state === BoardScreenState.StopNotFound
      ) {
        void storage.update((store) => {
          const favourites = withStopRemoved(store.favourites, stopId)

          return favourites === store.favourites ? store : { ...store, favourites }
        })
      }

      return result
    },
  }
}
