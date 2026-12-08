import { never, SearchRadius } from '@nearby-departures/core'
import type { TranslationKey } from '../i18n/fr.ts'
import { figure, type HelpText, helpText, label } from './help-text.tsx'

export enum HelpCard {
  NotActivated = 'NotActivated',
  Locating = 'Locating',
  Loading = 'Loading',
  LocationDenied = 'LocationDenied',
  NoFix = 'NoFix',
  NoStopNearby = 'NoStopNearby',
  EmptyBoard = 'EmptyBoard',
  AllLinesHidden = 'AllLinesHidden',
  Offline = 'Offline',
  ServerUnreachable = 'ServerUnreachable',
  ProviderDown = 'ProviderDown',
  StopIndexLoading = 'StopIndexLoading',
  ServerError = 'ServerError',
  InternalError = 'InternalError',
  Quota = 'Quota',
  EmptyStopBoard = 'EmptyStopBoard',
  StopNotFound = 'StopNotFound',
  LineEmpty = 'LineEmpty',
  SearchNoResult = 'SearchNoResult',
  SearchFailed = 'SearchFailed',
  FavouritesEmpty = 'FavouritesEmpty',
}

export const helpCards: readonly HelpCard[] = [
  HelpCard.NotActivated,
  HelpCard.Locating,
  HelpCard.Loading,
  HelpCard.LocationDenied,
  HelpCard.NoFix,
  HelpCard.NoStopNearby,
  HelpCard.EmptyBoard,
  HelpCard.AllLinesHidden,
  HelpCard.Offline,
  HelpCard.ServerUnreachable,
  HelpCard.ProviderDown,
  HelpCard.StopIndexLoading,
  HelpCard.ServerError,
  HelpCard.InternalError,
  HelpCard.Quota,
  HelpCard.EmptyStopBoard,
  HelpCard.StopNotFound,
  HelpCard.LineEmpty,
  HelpCard.SearchNoResult,
  HelpCard.SearchFailed,
  HelpCard.FavouritesEmpty,
]

export function helpCardTitleKey(card: HelpCard): TranslationKey {
  switch (card) {
    case HelpCard.NotActivated:
      return 'state.notActivated.title'
    case HelpCard.Locating:
      return 'state.locating.title'
    case HelpCard.Loading:
      return 'state.loading.title'
    case HelpCard.LocationDenied:
      return 'state.locationDenied.title'
    case HelpCard.NoFix:
      return 'state.noFix.title'
    case HelpCard.NoStopNearby:
      return 'state.noStopNearby.title'
    case HelpCard.EmptyBoard:
      return 'state.emptyBoard.title'
    case HelpCard.AllLinesHidden:
      return 'state.allLinesHidden.title'
    case HelpCard.Offline:
      return 'state.offline.title'
    case HelpCard.ServerUnreachable:
      return 'state.serverUnreachable.title'
    case HelpCard.ProviderDown:
      return 'state.providerDown.title'
    case HelpCard.StopIndexLoading:
      return 'state.stopIndexLoading.title'
    case HelpCard.ServerError:
      return 'state.serverError.title'
    case HelpCard.InternalError:
      return 'state.internalError.title'
    case HelpCard.Quota:
      return 'state.quota.title'
    case HelpCard.EmptyStopBoard:
      return 'state.emptyStopBoard.title'
    case HelpCard.StopNotFound:
      return 'state.stopNotFound.title'
    case HelpCard.LineEmpty:
      return 'state.lineEmpty.title'
    case HelpCard.SearchNoResult:
      return 'search.noResult.title'
    case HelpCard.SearchFailed:
      return 'search.failed.title'
    case HelpCard.FavouritesEmpty:
      return 'favourites.empty.title'
    default:
      return never(card)
  }
}

export function helpCardTerm(card: HelpCard): HelpText {
  switch (card) {
    case HelpCard.NoStopNearby:
      return helpText('state.noStopNearby.title', { radius: figure(SearchRadius.Nearby) })
    case HelpCard.InternalError:
      return helpText('state.internalError.title', { app: label('app.name') })
    case HelpCard.NotActivated:
    case HelpCard.Locating:
    case HelpCard.Loading:
    case HelpCard.LocationDenied:
    case HelpCard.NoFix:
    case HelpCard.EmptyBoard:
    case HelpCard.AllLinesHidden:
    case HelpCard.Offline:
    case HelpCard.ServerUnreachable:
    case HelpCard.ProviderDown:
    case HelpCard.StopIndexLoading:
    case HelpCard.ServerError:
    case HelpCard.Quota:
    case HelpCard.EmptyStopBoard:
    case HelpCard.StopNotFound:
    case HelpCard.LineEmpty:
    case HelpCard.SearchNoResult:
    case HelpCard.SearchFailed:
    case HelpCard.FavouritesEmpty:
      return { key: helpCardTitleKey(card), values: {} }
    default:
      return never(card)
  }
}

export function helpCardText(card: HelpCard): HelpText {
  switch (card) {
    case HelpCard.NotActivated:
      return helpText('help.states.notActivated', {
        field: label('activation.field.label'),
        scan: label('activation.scan'),
        refused: label('state.notActivated.refused.title'),
      })
    case HelpCard.Locating:
      return helpText('help.states.locating', {
        position: label('state.step.position'),
        departures: label('state.step.departures'),
      })
    case HelpCard.Loading:
      return helpText('help.states.loading')
    case HelpCard.LocationDenied:
      return helpText('help.states.locationDenied', {
        retry: label('state.action.retry'),
        chooseOnMap: label('state.action.chooseOnMap'),
      })
    case HelpCard.NoFix:
      return helpText('help.states.noFix', {
        retry: label('state.action.retry'),
        chooseOnMap: label('state.action.chooseOnMap'),
      })
    case HelpCard.NoStopNearby:
      return helpText('help.states.noStopNearby', {
        wider: figure(SearchRadius.Wider),
        widest: figure(SearchRadius.Widest),
      })
    case HelpCard.EmptyBoard:
      return helpText('help.states.emptyBoard')
    case HelpCard.AllLinesHidden:
      return helpText('help.states.allLinesHidden', { showLines: label('state.action.showLines') })
    case HelpCard.Offline:
      return helpText('help.states.offline')
    case HelpCard.ServerUnreachable:
      return helpText('help.states.serverUnreachable', { retry: label('state.action.retry') })
    case HelpCard.ProviderDown:
      return helpText('help.states.providerDown')
    case HelpCard.StopIndexLoading:
      return helpText('help.states.stopIndexLoading')
    case HelpCard.ServerError:
      return helpText('help.states.serverError')
    case HelpCard.InternalError:
      return helpText('help.states.internalError', {
        retry: label('state.action.retry'),
        home: label('start.title'),
        reload: label('state.action.reload'),
      })
    case HelpCard.Quota:
      return helpText('help.states.quota')
    case HelpCard.EmptyStopBoard:
      return helpText('help.states.emptyStopBoard')
    case HelpCard.StopNotFound:
      return helpText('help.states.stopNotFound')
    case HelpCard.LineEmpty:
      return helpText('help.states.lineEmpty', { back: label('state.action.backToBoard') })
    case HelpCard.SearchNoResult:
      return helpText('help.states.searchNoResult')
    case HelpCard.SearchFailed:
      return helpText('help.states.searchFailed', { retry: label('state.action.retry') })
    case HelpCard.FavouritesEmpty:
      return helpText('help.states.favouritesEmpty', { favourite: label('favourites.toggle.label') })
    default:
      return never(card)
  }
}
