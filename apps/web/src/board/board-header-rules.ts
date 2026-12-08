import { BoardScreenState, never } from '@nearby-departures/core'
import type { StateAction } from '../states/state-message.tsx'
import { type BoardChrome, BoardKind } from './board-chrome.ts'
import { offersSearch } from './state-actions.ts'
import type { ShownBoard } from './use-nearby-board.ts'

function keepsBoardHeader(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return true
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

export function holdsBoardHeader(
  chrome: BoardChrome,
  board: ShownBoard | undefined,
  showsList: boolean,
  state: BoardScreenState,
): boolean {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return showsList || (board !== undefined && keepsBoardHeader(state))
    case BoardKind.Stop:
      return true
    default:
      return never(chrome)
  }
}

function hidesHeaderSearchOnItsCard(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.NotActivated:
    case BoardScreenState.Offline:
    case BoardScreenState.ServerError:
      return true
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

export function showsHeaderSearch(
  chrome: BoardChrome,
  state: BoardScreenState,
  showsList: boolean,
  actions: readonly StateAction[],
): boolean {
  if (showsList) {
    return true
  }

  if (offersSearch(actions)) {
    return false
  }

  switch (chrome.kind) {
    case BoardKind.Nearby:
      return !hidesHeaderSearchOnItsCard(state)
    case BoardKind.Stop:
      return true
    default:
      return never(chrome)
  }
}
