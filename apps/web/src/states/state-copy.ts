import {
  ApiErrorCode,
  BoardScreenState,
  type KnownTransportMode,
  knownTransportModes,
  never,
  SearchRadius,
  swissClockTime,
  widerRadiusThan,
} from '@nearby-departures/core'
import type { ApiFailure, FailureScreenState } from '../api/api-client.ts'
import { modesLabel, modesOfLabel } from '../board/mode-label.ts'
import { stopDisplayName } from '../board/stop-name.ts'
import { announce } from '../i18n/announce.ts'
import { numberText } from '../i18n/number.ts'
import { t } from '../i18n/t.ts'

export enum StateIcon {
  Key = 'Key',
  Pin = 'Pin',
  PinOff = 'PinOff',
  AroundMe = 'AroundMe',
  AroundMeOff = 'AroundMeOff',
  Live = 'Live',
  Clock = 'Clock',
  Offline = 'Offline',
  Warn = 'Warn',
  Search = 'Search',
  Star = 'Star',
}

export enum StateTone {
  Brand = 'Brand',
  Quiet = 'Quiet',
  Sand = 'Sand',
  Warn = 'Warn',
}

export enum LoadingStep {
  Position = 'Position',
  Departures = 'Departures',
}

export enum TitleForm {
  Shown = 'Shown',
  Hidden = 'Hidden',
}

export interface FailureContext {
  failure: ApiFailure
  failedAt: number
  deviceOnline: boolean
}

export interface StateCopy {
  title: string
  text: string
  more?: string
}

export interface ModesTitle {
  form: TitleForm
  hiddenModes: readonly KnownTransportMode[]
}

export interface StateMessage extends StateCopy {
  icon: StateIcon
  tone: StateTone
  modesTitle?: ModesTitle
  currentStep?: LoadingStep
  searchedRadius?: SearchRadius
  showsPlaceholders?: boolean
  showsTheCloud?: boolean
}

export interface NearbyScope {
  radius: SearchRadius
  hiddenModes: readonly KnownTransportMode[]
  aroundPlace: boolean
}

const millisecondsPerSecond = 1000
const mostShownModesInTitle = 2
const fewestShownModesInTitle = 1
const noModeHidden: NearbyScope = { radius: SearchRadius.Nearby, hiddenModes: [], aroundPlace: false }

export function availableAgainAt(context: FailureContext | undefined): string {
  return swissClockTime((context?.failedAt ?? 0) + (context?.failure.retryAfterSeconds ?? 0) * millisecondsPerSecond)
}

function modesTitleOf(hiddenModes: readonly KnownTransportMode[]): ModesTitle | undefined {
  if (hiddenModes.length === 0) {
    return undefined
  }

  const shownCount = knownTransportModes.length - hiddenModes.length
  const namesShownModes = shownCount >= fewestShownModesInTitle && shownCount <= mostShownModesInTitle

  return { form: namesShownModes ? TitleForm.Shown : TitleForm.Hidden, hiddenModes }
}

function shownModesOf(modesTitle: ModesTitle): KnownTransportMode[] {
  return knownTransportModes.filter((mode) => !modesTitle.hiddenModes.includes(mode))
}

function noStopNearbyMessage({ radius, hiddenModes, aroundPlace }: NearbyScope): StateMessage {
  const radiusText = numberText(radius)
  const text = widerRadiusThan(radius) === undefined ? t('state.noStopNearby.textLast') : t('state.noStopNearby.text')
  const modesTitle = modesTitleOf(hiddenModes)

  const icon = aroundPlace ? StateIcon.Pin : StateIcon.AroundMe
  const card = { icon, tone: StateTone.Sand, text, searchedRadius: radius }

  if (modesTitle === undefined) {
    return { ...card, title: t('state.noStopNearby.title', { radius: radiusText }) }
  }

  switch (modesTitle.form) {
    case TitleForm.Shown:
      return {
        ...card,
        title: t('state.noStopNearby.titleShown', {
          modes: modesOfLabel(shownModesOf(modesTitle)),
          radius: radiusText,
        }),
        modesTitle,
      }
    case TitleForm.Hidden:
      return {
        ...card,
        title: t('state.noStopNearby.titleHidden', { modes: modesLabel(modesTitle.hiddenModes), radius: radiusText }),
        modesTitle,
      }
    default:
      return never(modesTitle.form)
  }
}

function emptyBoardMessage({ hiddenModes, aroundPlace }: NearbyScope): StateMessage {
  const text = t('state.emptyBoard.text')
  const modesTitle = modesTitleOf(hiddenModes)

  const card = { icon: StateIcon.Clock, tone: StateTone.Quiet, text }

  if (modesTitle === undefined) {
    return { ...card, title: aroundPlace ? t('state.emptyBoard.place.title') : t('state.emptyBoard.title') }
  }

  switch (modesTitle.form) {
    case TitleForm.Shown: {
      const modes = modesOfLabel(shownModesOf(modesTitle))

      return {
        ...card,
        title: aroundPlace
          ? t('state.emptyBoard.place.titleShown', { modes })
          : t('state.emptyBoard.titleShown', { modes }),
        modesTitle,
      }
    }
    case TitleForm.Hidden: {
      const modes = modesLabel(modesTitle.hiddenModes)

      return {
        ...card,
        title: aroundPlace
          ? t('state.emptyBoard.place.titleHidden', { modes })
          : t('state.emptyBoard.titleHidden', { modes }),
        modesTitle,
      }
    }
    default:
      return never(modesTitle.form)
  }
}

function offlineMessage(context: FailureContext | undefined): StateMessage {
  if (context?.deviceOnline === true) {
    return {
      icon: StateIcon.Warn,
      tone: StateTone.Warn,
      title: t('state.serverUnreachable.title'),
      text: t('state.serverUnreachable.text'),
    }
  }

  return {
    icon: StateIcon.Offline,
    tone: StateTone.Sand,
    title: t('state.offline.title'),
    text: t('state.offline.text'),
    more: t('state.offline.more'),
  }
}

function serverErrorMessage(context: FailureContext | undefined): StateMessage {
  if (context?.failure.code === ApiErrorCode.StopIndexUnavailable) {
    return {
      icon: StateIcon.Clock,
      tone: StateTone.Quiet,
      title: t('state.stopIndexLoading.title'),
      text: t('state.stopIndexLoading.text'),
    }
  }

  return {
    icon: StateIcon.Warn,
    tone: StateTone.Warn,
    title: t('state.serverError.title'),
    text: t('state.serverError.text'),
  }
}

export function loadingMessage(): StateMessage {
  return {
    icon: StateIcon.Live,
    tone: StateTone.Quiet,
    title: t('state.loading.title'),
    text: t('state.loading.text'),
    showsPlaceholders: true,
  }
}

export function activationRequiredMessage(scans: boolean): StateMessage {
  const app = t('app.name')

  return {
    icon: StateIcon.Key,
    tone: StateTone.Brand,
    title: t('state.notActivated.title'),
    text: scans ? t('state.notActivated.text', { app }) : t('state.notActivated.textNoCamera', { app }),
  }
}

function notActivatedMessage(context: FailureContext | undefined): StateMessage {
  if (context !== undefined) {
    return {
      icon: StateIcon.Warn,
      tone: StateTone.Warn,
      title: t('state.notActivated.refused.title'),
      text: t('state.notActivated.refused.text', { app: t('app.name') }),
    }
  }

  return activationRequiredMessage(false)
}

function failureMessageOf(state: FailureScreenState, context: FailureContext | undefined): StateMessage {
  switch (state) {
    case BoardScreenState.NotActivated:
      return notActivatedMessage(context)
    case BoardScreenState.StopNotFound:
      return {
        icon: StateIcon.PinOff,
        tone: StateTone.Sand,
        title: t('state.stopNotFound.title'),
        text: t('state.stopNotFound.text'),
      }
    case BoardScreenState.Offline:
      return offlineMessage(context)
    case BoardScreenState.ProviderUnavailable:
      return {
        icon: StateIcon.Warn,
        tone: StateTone.Warn,
        title: t('state.providerDown.title'),
        text: t('state.providerDown.text'),
      }
    case BoardScreenState.QuotaReached:
      return {
        icon: StateIcon.Clock,
        tone: StateTone.Sand,
        title: t('state.quota.title'),
        text: t('state.quota.text', { time: availableAgainAt(context) }),
        more: t('state.quota.more'),
      }
    case BoardScreenState.ServerError:
      return serverErrorMessage(context)
    default:
      return never(state)
  }
}

export function stateMessageOf(
  state: BoardScreenState,
  context: FailureContext | undefined,
  scope: NearbyScope = noModeHidden,
): StateMessage | undefined {
  switch (state) {
    case BoardScreenState.Live:
      return undefined
    case BoardScreenState.Stale:
      return loadingMessage()
    case BoardScreenState.Loading:
      return scope.aroundPlace ? loadingMessage() : { ...loadingMessage(), currentStep: LoadingStep.Departures }
    case BoardScreenState.Locating:
      return {
        icon: StateIcon.AroundMe,
        tone: StateTone.Quiet,
        title: t('state.locating.title'),
        text: t('state.locating.text'),
        currentStep: LoadingStep.Position,
        showsPlaceholders: true,
      }
    case BoardScreenState.LocationDenied:
      return {
        icon: StateIcon.AroundMeOff,
        tone: StateTone.Sand,
        title: t('state.locationDenied.title'),
        text: t('state.locationDenied.text'),
        more: t('state.locationDenied.more'),
      }
    case BoardScreenState.NoPositionFix:
      return {
        icon: StateIcon.AroundMe,
        tone: StateTone.Sand,
        title: t('state.noFix.title'),
        text: t('state.noFix.text'),
        more: t('state.noFix.more'),
      }
    case BoardScreenState.NoStopNearby:
      return noStopNearbyMessage(scope)
    case BoardScreenState.EmptyBoard:
      return emptyBoardMessage(scope)
    case BoardScreenState.NotActivated:
    case BoardScreenState.StopNotFound:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return failureMessageOf(state, context)
    default:
      return never(state)
  }
}

export function stopStateMessageOf(
  state: BoardScreenState,
  context: FailureContext | undefined,
): StateMessage | undefined {
  switch (state) {
    case BoardScreenState.EmptyBoard:
      return {
        icon: StateIcon.Clock,
        tone: StateTone.Quiet,
        title: t('state.emptyStopBoard.title'),
        text: t('state.emptyStopBoard.text'),
      }
    case BoardScreenState.Loading:
      return loadingMessage()
    case BoardScreenState.Live:
    case BoardScreenState.Stale:
    case BoardScreenState.Locating:
    case BoardScreenState.LocationDenied:
    case BoardScreenState.NoPositionFix:
    case BoardScreenState.NoStopNearby:
    case BoardScreenState.NotActivated:
    case BoardScreenState.StopNotFound:
    case BoardScreenState.Offline:
    case BoardScreenState.ProviderUnavailable:
    case BoardScreenState.QuotaReached:
    case BoardScreenState.ServerError:
      return stateMessageOf(state, context)
    default:
      return never(state)
  }
}

export function filterEmptiedAnnouncementOf(message: StateMessage): string {
  const modesTitle = message.modesTitle

  if (modesTitle === undefined) {
    return announce(message.title)
  }

  switch (modesTitle.form) {
    case TitleForm.Hidden:
      return announce(message.title)
    case TitleForm.Shown:
      return announce(t('board.modesHidden', { modes: modesLabel(modesTitle.hiddenModes) }), message.title)
    default:
      return never(modesTitle.form)
  }
}

export function stopBoardAnnouncementOf(stopName: string): string {
  const stop = stopDisplayName(stopName).trim()

  return stop === '' ? announce(t('announce.stopBoardUnnamed')) : announce(t('announce.stopBoard', { stop }))
}

export function searchFailureOf(context: FailureContext): StateMessage {
  const reason = failureMessageOf(context.failure.state, context)

  return {
    icon: StateIcon.Warn,
    tone: StateTone.Warn,
    title: t('search.failed.title'),
    text: context.failure.state === BoardScreenState.Offline ? reason.text : announce(reason.title, reason.text),
  }
}

export function searchNoResultOf(): StateMessage {
  return {
    icon: StateIcon.Search,
    tone: StateTone.Sand,
    title: t('search.noResult.title'),
    text: t('search.noResult.text'),
  }
}

export function searchAnnouncementOf(resultCount: number | undefined, failure: StateCopy | undefined): string {
  if (failure !== undefined) {
    return announce(failure.title, failure.text)
  }

  switch (resultCount) {
    case undefined:
      return ''
    case 0:
      return announce(searchNoResultOf().title)
    case 1:
      return announce(t('search.oneResult'))
    default:
      return announce(t('search.resultCount', { n: numberText(resultCount) }))
  }
}
