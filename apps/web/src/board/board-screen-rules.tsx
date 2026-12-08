import {
  BoardScreenState,
  BoardView,
  type GeoPoint,
  groupWayOuts,
  type HiddenLine,
  type KnownTransportMode,
  sortWayOuts,
  type WayOut,
  never,
  type Reach,
} from '@nearby-departures/core'
import { useEffect } from 'preact/hooks'
import { BoardTiming } from '../app/timing.ts'
import { type ReturnTarget, ReturnTargetKind } from '../app/use-screen-history.ts'
import { announce, spokenPlaceName } from '../i18n/announce.ts'
import { t } from '../i18n/t.ts'
import { Layout } from '../layout/layout.ts'
import {
  filterEmptiedAnnouncementOf,
  loadingMessage,
  type StateMessage,
  stateMessageOf,
  stopBoardAnnouncementOf,
  stopStateMessageOf,
} from '../states/state-copy.ts'
import type { StateAction } from '../states/state-message.tsx'
import {
  type BoardChrome,
  BoardKind,
  hiddenModesOfChrome,
  modesMissingFrom,
  type NearbyChrome,
  type PlaceChrome,
} from './board-chrome.ts'
import { type MapChrome, MapPlacement } from '../map/map-chrome.ts'
import { type MapOrigin, mapOriginOf } from '../map/map-origin.ts'
import { noPlaceDropNotice, type PlaceDropNotice, placeDroppedAnnouncement } from '../place/place-drop-notice.tsx'
import { type SavePositionOffer, savePositionOfferOf } from '../place/save-current-position.tsx'
import type { PlaceNotice } from '../place/save-place.ts'
import { modesLabel } from './mode-label.ts'
import { nearbyActions, stopActions } from './state-actions.ts'
import type { BoardScreenView, ShownBoard } from './use-nearby-board.ts'
import type { ScreenCopy } from './use-screen-focus.ts'

export function showsBoard(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return true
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

export function namesAllLinesHidden(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.EmptyBoard:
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
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

export function wayOutsOf(board: ShownBoard | undefined, now: number, reach: Reach): WayOut[] {
  if (board === undefined) {
    return []
  }

  return sortWayOuts(groupWayOuts(board.departures, now, board.stops, reach))
}

export function messageOf(state: BoardScreenState, view: BoardScreenView, chrome: BoardChrome): StateMessage {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return (
        stateMessageOf(state, view.failureContext, {
          radius: chrome.radius,
          hiddenModes: modesMissingFrom(chrome, view.board?.hiddenModes ?? []),
          aroundPlace: chrome.place !== undefined,
        }) ?? loadingMessage()
      )
    case BoardKind.Stop:
      return stopStateMessageOf(state, view.failureContext) ?? loadingMessage()
    default:
      return never(chrome)
  }
}

function boardTimingOf(state: BoardScreenState): BoardTiming | undefined {
  switch (state) {
    case BoardScreenState.Live:
      return BoardTiming.FreshBoard
    case BoardScreenState.Stale:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return BoardTiming.LastBoard
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.StopNotFound:
      return undefined
    default:
      return never(state)
  }
}

export function BoardShownMark({ chrome, state }: { chrome: BoardChrome; state: BoardScreenState }) {
  useEffect(() => {
    const timing = boardTimingOf(state)
    if (timing === undefined) {
      return
    }

    switch (chrome.kind) {
      case BoardKind.Nearby:
        chrome.onBoardShown(timing)
        break
      case BoardKind.Stop:
        chrome.onBoardShown?.(timing)
        break
      default:
        return never(chrome)
    }
  }, [chrome, state])

  return null
}

export function boardViewOf(chrome: BoardChrome): BoardView {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return chrome.boardView
    case BoardKind.Stop:
      return BoardView.ByLine
    default:
      return never(chrome)
  }
}

export function cardActionsOf(
  chrome: BoardChrome,
  state: BoardScreenState,
  onRetry: () => void,
  missingModes: readonly KnownTransportMode[],
): StateAction[] {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return nearbyActions(state, chrome, onRetry, missingModes)
    case BoardKind.Stop:
      return stopActions(state, chrome, onRetry)
    default:
      return never(chrome)
  }
}

export function screenCopyOf(
  chrome: BoardChrome,
  card: StateMessage | undefined,
  returnTo: ReturnTarget | undefined,
): ScreenCopy {
  const copy = boardCopyOf(chrome, card, returnTo)
  const shown = returnTo?.kind === ReturnTargetKind.Row ? { ...copy, arrival: '' } : copy

  return placeDropNoticeOf(chrome).shown ? { ...shown, notice: placeDroppedAnnouncement() } : shown
}

function holdsAPosition(state: BoardScreenState, showsList: boolean): boolean {
  switch (state) {
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
      return true
    case BoardScreenState.Loading:
    case BoardScreenState.Offline:
      return showsList
    case BoardScreenState.Locating:
    case BoardScreenState.NotActivated:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

type KnownPosition = Pick<BoardScreenView, 'fix' | 'awaitsNewPosition' | 'continuity'>

export function savePositionOfferOfBoard(
  chrome: BoardChrome,
  shownState: BoardScreenState,
  showsList: boolean,
  position: KnownPosition,
  busy: boolean,
  onSaving: (saved: Promise<PlaceNotice | undefined>) => void,
): SavePositionOffer | undefined {
  switch (chrome.kind) {
    case BoardKind.Nearby: {
      const saving = chrome.positionSaving

      return saving === undefined || !holdsAPosition(shownState, showsList)
        ? undefined
        : savePositionOfferOf(position, chrome.place !== undefined, busy, (saved) => {
            onSaving(saving.onSave(saved))
          })
    }
    case BoardKind.Stop:
      return undefined
    default:
      return never(chrome)
  }
}

export function aroundAnnouncementOf(chrome: NearbyChrome): string {
  return chrome.place === undefined
    ? announce(t('announce.board'))
    : announce(t('announce.placeInUse', { name: spokenPlaceName(chrome.place.name) }))
}

function boardCopyOf(
  chrome: BoardChrome,
  card: StateMessage | undefined,
  returnTo: ReturnTarget | undefined,
): ScreenCopy {
  switch (chrome.kind) {
    case BoardKind.Nearby: {
      const around = aroundAnnouncementOf(chrome)
      const copy = {
        arrival: around,
        shown: announce(t('announce.updatedNow')),
        opened: around,
        origin: around,
        ...(chrome.place === undefined ? {} : { openedOnCard: around }),
      }

      return returnTo?.kind === ReturnTargetKind.Menu && card !== undefined
        ? { ...copy, cardOnReturn: filterEmptiedAnnouncementOf(card) }
        : copy
    }
    case BoardKind.Stop:
      return { arrival: stopBoardAnnouncementOf(chrome.stopName), shown: announce(t('announce.departuresShown')) }
    default:
      return never(chrome)
  }
}

export function chosenModesMessageOf(chrome: BoardChrome, card: StateMessage | undefined): string {
  const chosenHidden = hiddenModesOfChrome(chrome)

  if (chosenHidden.length === 0) {
    return announce(t('announce.allModes'))
  }

  return card === undefined
    ? announce(t('board.modesHidden', { modes: modesLabel(chosenHidden) }))
    : filterEmptiedAnnouncementOf(card)
}

export function hiddenLinesHereOf(chrome: BoardChrome): readonly HiddenLine[] {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return chrome.hiddenLinesHere
    case BoardKind.Stop:
      return []
    default:
      return never(chrome)
  }
}

export function toggleMessageOf(chrome: BoardChrome, card: StateMessage | undefined): string {
  const chosen = chosenModesMessageOf(chrome, card)

  return chrome.kind === BoardKind.Nearby && chrome.modesNotKept ? announce(chosen, t('modes.notKept')) : chosen
}

export function withShownModesChange(chrome: BoardChrome, onToggle: () => void): BoardChrome {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return {
        ...chrome,
        onShownModesChange: (change) => {
          onToggle()
          chrome.onShownModesChange(change)
        },
      }
    case BoardKind.Stop:
      return chrome
    default:
      return never(chrome)
  }
}

export const nearbyBoardKey = 'nearby'

export function stopBoardKeyOf(stopId: string): string {
  return `stop ${stopId}`
}

export function placeBoardKeyOf(placeKey: string): string {
  return `nearby place ${placeKey}`
}

export function boardKeyOf(chrome: BoardChrome): string {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return chrome.place === undefined ? nearbyBoardKey : placeBoardKeyOf(chrome.place.key)
    case BoardKind.Stop:
      return stopBoardKeyOf(chrome.stopId)
    default:
      return never(chrome)
  }
}

function positionCannotBeHad(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
      return true
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
    case BoardScreenState.NotActivated:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.StopNotFound:
      return false
    default:
      return never(state)
  }
}

export function mapOriginOfBoard(
  state: BoardScreenState,
  { fix, continuity }: KnownPosition,
  place: GeoPoint | undefined,
): MapOrigin {
  return mapOriginOf({ place, fix, continuity, locating: !positionCannotBeHad(state) })
}

export function placeDropNoticeOf(chrome: BoardChrome): PlaceDropNotice {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return chrome.placeDropNotice ?? noPlaceDropNotice
    case BoardKind.Stop:
      return noPlaceDropNotice
    default:
      return never(chrome)
  }
}

export function placeOfChrome(chrome: BoardChrome): PlaceChrome | undefined {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return chrome.place
    case BoardKind.Stop:
      return undefined
    default:
      return never(chrome)
  }
}

export function boardHasAnswered(state: BoardScreenState): boolean {
  switch (state) {
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
      return false
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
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
      return true
    default:
      return never(state)
  }
}

export function mapChromeOf(chrome: BoardChrome, state: BoardScreenState): MapChrome | undefined {
  switch (chrome.kind) {
    case BoardKind.Nearby:
      return state === BoardScreenState.NotActivated ? undefined : chrome.map
    case BoardKind.Stop:
      return undefined
    default:
      return never(chrome)
  }
}

export function boardClassOf(map: MapChrome | undefined, layout: Layout): string {
  if (map === undefined) {
    return 'board'
  }

  if (layout === Layout.SideBySide) {
    return 'board board-with-map board-side-by-side'
  }

  switch (map.placement) {
    case MapPlacement.UnderHeader:
      return 'board board-with-map'
    case MapPlacement.Last:
      return 'board board-with-map board-map-last'
    default:
      return never(map.placement)
  }
}
