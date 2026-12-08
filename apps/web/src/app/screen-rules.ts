import {
  BoardScreenState,
  type ClientStore,
  never,
  StartChoiceKind,
  type StopBoard,
  type StopCopy,
} from '@nearby-departures/core'
import type { BoardApi } from '../favourites/favourite-answers.ts'
import type { LineOpening } from '../line/line-opening.ts'
import { LineOrigin, type LineScreenEntry, type Screen, ScreenKind, type StartScreenWay } from './use-screen-history.ts'

export type AppApiClient = BoardApi

export type { MapApi } from '../map/map-chrome.ts'

export function lineScreenOf(origin: LineScreenEntry['origin'], opening: LineOpening): LineScreenEntry {
  return {
    kind: ScreenKind.Line,
    origin,
    pairs: [...opening.pairs],
    stopIds: [...opening.stopIds],
    title: opening.title,
    titleDestinationId: opening.titleDestinationId,
    mode: opening.mode,
    lineCode: opening.lineCode,
    ...(opening.lineColour === undefined ? {} : { lineColour: opening.lineColour }),
  }
}

export function answersOnScreen(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
      return true
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
    case BoardScreenState.NotActivated:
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

export function keptFavouriteBoardOf(store: ClientStore, stopId: string): StopBoard | undefined {
  const choice = store.startChoice

  return choice?.kind === StartChoiceKind.Favourite && choice.stopId === stopId ? choice.board : undefined
}

export function screenKeyOf(screen: Screen): string {
  switch (screen.kind) {
    case ScreenKind.Board:
      return 'board'
    case ScreenKind.Search:
      return 'search'
    case ScreenKind.Stop:
      return `stop ${screen.stopId}`
    case ScreenKind.Settings:
      return 'settings'
    case ScreenKind.Start:
      return 'start'
    case ScreenKind.Favourites:
      return 'favourites'
    case ScreenKind.Help:
      return 'help'
    case ScreenKind.About:
      return 'about'
    case ScreenKind.Line:
      return 'line'
    case ScreenKind.ReplaceActivation:
      return 'replace activation'
    default:
      return never(screen)
  }
}

export function readsTheNearbyBoard(screen: Screen): boolean {
  switch (screen.kind) {
    case ScreenKind.Board:
      return true
    case ScreenKind.Line:
      return screen.origin.kind === LineOrigin.Nearby
    case ScreenKind.Search:
    case ScreenKind.Stop:
    case ScreenKind.Settings:
    case ScreenKind.Start:
    case ScreenKind.Favourites:
    case ScreenKind.Help:
    case ScreenKind.About:
    case ScreenKind.ReplaceActivation:
      return false
    default:
      return never(screen)
  }
}

export function stopScreenOf(stop: StopCopy, startWay: StartScreenWay): Screen {
  return { kind: ScreenKind.Stop, stopId: stop.id, stopName: stop.name, stopModes: [...stop.modes], startWay }
}
