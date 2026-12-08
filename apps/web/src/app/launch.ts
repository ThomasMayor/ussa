import {
  favouriteStopsOf,
  never,
  reopenChoiceOf,
  StartChoiceKind,
  type StartChoiceState,
} from '@nearby-departures/core'
import {
  type BoardScreenEntry,
  LineOrigin,
  type ReturnTarget,
  ReturnTargetKind,
  type Screen,
  ScreenKind,
  StartScreenWay,
} from './use-screen-history.ts'

export interface LaunchScreen {
  screen: Screen
  startReturnTo: ReturnTarget
}

const nearbyLaunch: LaunchScreen = {
  screen: { kind: ScreenKind.Board },
  startReturnTo: { kind: ReturnTargetKind.NearbyChoice },
}

export function placeBoardOf(placeId: string, startWay: StartScreenWay): BoardScreenEntry {
  return { kind: ScreenKind.Board, placeId, startWay }
}

export function boardWithoutPlace({ startWay, returnTo }: BoardScreenEntry): BoardScreenEntry {
  return {
    kind: ScreenKind.Board,
    ...(startWay === undefined ? {} : { startWay }),
    ...(returnTo === undefined ? {} : { returnTo }),
  }
}

export function boardWithPlace(board: BoardScreenEntry, placeId: string): BoardScreenEntry {
  return { ...boardWithoutPlace(board), placeId }
}

export function launchScreenOf(state: StartChoiceState): LaunchScreen {
  const choice = reopenChoiceOf(state)

  switch (choice.kind) {
    case StartChoiceKind.Nearby:
      return nearbyLaunch
    case StartChoiceKind.Favourite: {
      const favourite = favouriteStopsOf(state.favourites).find(({ id }) => id === choice.stopId)

      if (favourite === undefined) {
        return nearbyLaunch
      }

      return {
        screen: {
          kind: ScreenKind.Stop,
          stopId: favourite.id,
          stopName: favourite.name,
          stopModes: favourite.modes,
          startWay: StartScreenWay.Back,
        },
        startReturnTo: { kind: ReturnTargetKind.Favourite, stopId: favourite.id },
      }
    }
    case StartChoiceKind.Place:
      return {
        screen: placeBoardOf(choice.placeId, StartScreenWay.Back),
        startReturnTo: { kind: ReturnTargetKind.Place, placeId: choice.placeId },
      }
    default:
      return never(choice)
  }
}

export function looksForPosition(screen: Screen): boolean {
  switch (screen.kind) {
    case ScreenKind.Board:
    case ScreenKind.Search:
      return true
    case ScreenKind.Line:
      return screen.origin.kind === LineOrigin.Nearby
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
