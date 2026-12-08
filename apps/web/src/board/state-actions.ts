import {
  BoardScreenState,
  type KnownTransportMode,
  knownTransportModes,
  never,
  widerRadiusThan,
} from '@nearby-departures/core'
import { ReturnTargetKind } from '../app/use-screen-history.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'
import { retryAction, type StateAction } from '../states/state-message.tsx'
import type { BoardChrome, NearbyChrome, StopChrome } from './board-chrome.ts'

function searchAction(chrome: BoardChrome, primary: boolean): StateAction {
  return {
    label: t('search.placeholder'),
    primary,
    opensSearch: true,
    onClick: () => {
      chrome.onSearch({ kind: ReturnTargetKind.StateSearch })
    },
  }
}

function showAllModesActions(chrome: NearbyChrome, missingModes: readonly KnownTransportMode[]): StateAction[] {
  if (missingModes.length === 0) {
    return []
  }

  return [
    {
      label: t('state.action.showAllModes'),
      primary: true,
      onClick: () => {
        chrome.onShownModesChange(() => [...knownTransportModes])
      },
    },
  ]
}

function chooseOnMapActions(chrome: NearbyChrome, primary: boolean): StateAction[] {
  const map = chrome.map

  if (map === undefined || map.shown) {
    return []
  }

  return [
    {
      label: t('state.action.chooseOnMap'),
      primary,
      mapControl: true,
      onClick: () => {
        map.onShownChange(true)
      },
    },
  ]
}

function locationDeniedActions(chrome: NearbyChrome): StateAction[] {
  const chooseOnMap = chooseOnMapActions(chrome, true)
  const retry = chrome.onRetryPosition === undefined ? [] : [{ ...retryAction(chrome.onRetryPosition), primary: false }]

  return [...chooseOnMap, searchAction(chrome, chooseOnMap.length === 0), ...retry]
}

function noPositionFixActions(chrome: NearbyChrome): StateAction[] {
  if (chrome.onRetryPosition === undefined) {
    return locationDeniedActions(chrome)
  }

  return [retryAction(chrome.onRetryPosition), ...chooseOnMapActions(chrome, false), searchAction(chrome, false)]
}

function noStopNearbyActions(chrome: NearbyChrome, missingModes: readonly KnownTransportMode[]): StateAction[] {
  const showAll = showAllModesActions(chrome, missingModes)
  const wider = widerRadiusThan(chrome.radius)
  const widen =
    wider === undefined || chrome.onWidenRadius === undefined
      ? []
      : [
          {
            label: t('state.action.widen', { radius: numberText(wider) }),
            primary: showAll.length === 0,
            onClick: chrome.onWidenRadius,
          },
        ]

  return [...showAll, ...widen, searchAction(chrome, showAll.length === 0 && widen.length === 0)]
}

export function nearbyActions(
  state: BoardScreenState,
  chrome: NearbyChrome,
  onRetry: () => void,
  missingModes: readonly KnownTransportMode[],
): StateAction[] {
  switch (state) {
    case BoardScreenState.LocationDenied:
      return locationDeniedActions(chrome)
    case BoardScreenState.NoPositionFix:
      return noPositionFixActions(chrome)
    case BoardScreenState.NoStopNearby:
      return noStopNearbyActions(chrome, missingModes)
    case BoardScreenState.EmptyBoard:
      return [...showAllModesActions(chrome, missingModes), searchAction(chrome, false)]
    case BoardScreenState.Offline:
    case BoardScreenState.ServerError:
      return [retryAction(onRetry)]
    case BoardScreenState.ProviderUnavailable:
      return [retryAction(onRetry), searchAction(chrome, false)]
    case BoardScreenState.NotActivated:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.StopNotFound:
      return []
    default:
      return never(state)
  }
}

export function stopActions(state: BoardScreenState, chrome: StopChrome, onRetry: () => void): StateAction[] {
  switch (state) {
    case BoardScreenState.StopNotFound:
      return [searchAction(chrome, true)]
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.ServerError:
      return [retryAction(onRetry)]
    case BoardScreenState.NotActivated:
    case BoardScreenState.Locating:
    case BoardScreenState.Loading:
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.EmptyBoard:
    case BoardScreenState.QuotaReached:
      return []
    default:
      return never(state)
  }
}

export function offersSearch(actions: readonly StateAction[]): boolean {
  return actions.some((action) => action.opensSearch === true)
}
